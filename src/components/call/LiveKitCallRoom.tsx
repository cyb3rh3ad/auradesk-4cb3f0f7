import { useState, useEffect, useLayoutEffect, useCallback, useRef } from 'react';
import {
  LiveKitRoom,
  useRoomContext,
  useParticipants,
  useLocalParticipant,
  useTracks,
  useConnectionState,
  isTrackReference,
  VideoTrack,
  RoomAudioRenderer,
  StartAudio,
} from '@livekit/components-react';
import '@livekit/components-styles';
import {
  RoomEvent,
  Track,
  DisconnectReason,
  ScreenSharePresets,
  ConnectionState,
  ParticipantEvent,
  VideoQuality,
  type ConnectionQuality,
  type LocalVideoTrack,
  type RoomOptions,
  type TrackPublishOptions,
  type VideoCaptureOptions,
} from 'livekit-client';
import {
  VIDEO_QUALITY_CHOICES,
  autoSendLevel,
  loadVideoQuality,
  saveVideoQuality,
  sendLevelNote,
  videoQualityHint,
  videoQualityLabel,
  videoSettings,
  type SendLevel,
  type VideoQualityChoice,
} from '@/lib/videoQuality';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { takeCallToken } from '@/lib/callConnection';
import { callRingtone } from '@/utils/callRingtone';
import { callGrid, CALL_TILE_GAP } from '@/lib/callGrid';
import { Button } from '@/components/ui/button';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { useCallPeople } from '@/hooks/useCallPeople';
import { callPerson, callInitials } from '@/lib/callPeople';
import { Mic, MicOff, PhoneOff, Loader2, Video, VideoOff, RefreshCw, WifiOff, MonitorUp, MonitorOff, Maximize2, SwitchCamera, Camera, SlidersHorizontal } from 'lucide-react';
import { cn } from '@/lib/utils';
import { canShareScreen as deviceCanShareScreen, isHandheld, thisDevice } from '@/lib/screenShare';
import { TransformWrapper, TransformComponent } from 'react-zoom-pan-pinch';
import { motion, AnimatePresence } from 'framer-motion';

type PiPMode = 'mini' | 'small' | 'medium' | 'full';

export interface LiveKitCallRoomProps {
  roomName: string;
  participantName: string;
  onDisconnect: () => void;
  className?: string;
  initialVideo?: boolean;
  initialAudio?: boolean;
  isHost?: boolean;
  pipMode?: PiPMode;
  /** Help sessions: 'share' asks this person for their screen straight away, 'view' waits for the other's. */
  screenRole?: 'share' | 'view';
}

const MAX_TOKEN_RETRIES = 3;
const TOKEN_RETRY_DELAY = 1500;
/** How many times a dropped call rejoins by itself before asking the person. */
const MAX_AUTO_REJOINS = 3;

// Tuned for low delay on weak connections: quality adapts per viewer, silence is not sent,
// and audio carries redundancy so short packet loss does not cut words.
const cameraCapture = (choice: VideoQualityChoice, facingMode?: 'user' | 'environment'): VideoCaptureOptions => {
  const { width, height, maxFramerate } = videoSettings(choice);
  return { resolution: { width, height, frameRate: maxFramerate }, ...(facingMode ? { facingMode } : {}) };
};

const cameraPublish = (choice: VideoQualityChoice): TrackPublishOptions => {
  const { maxBitrate, maxFramerate } = videoSettings(choice);
  return { simulcast: true, videoCodec: 'vp8', videoEncoding: { maxBitrate, maxFramerate } };
};

const SEND_LEVELS: Record<SendLevel, VideoQuality> = {
  high: VideoQuality.HIGH,
  medium: VideoQuality.MEDIUM,
  low: VideoQuality.LOW,
};

// Received pictures are asked for at the screen's real sharpness, so they are not blurry on phones and sharp displays.
const roomOptions = (choice: VideoQualityChoice): RoomOptions => ({
  adaptiveStream: { pixelDensity: 'screen' },
  dynacast: true,
  disconnectOnPageLeave: true,
  audioCaptureDefaults: {
    echoCancellation: true,
    noiseSuppression: true,
    autoGainControl: true,
  },
  videoCaptureDefaults: cameraCapture(choice),
  publishDefaults: {
    dtx: true,
    red: true,
    ...cameraPublish(choice),
  },
});

export function LiveKitCallRoom({
  roomName,
  participantName,
  onDisconnect,
  className,
  initialVideo = false,
  initialAudio = true,
  isHost = false,
  pipMode = 'full',
  screenRole,
}: LiveKitCallRoomProps) {
  const [token, setToken] = useState<string | null>(null);
  const [livekitUrl, setLivekitUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [canRetry, setCanRetry] = useState(true);
  const [isLoading, setIsLoading] = useState(true);
  const [isRejoining, setIsRejoining] = useState(false);
  const [deviceProblem, setDeviceProblem] = useState<string | null>(null);
  // Each connection attempt gets its own room instance.
  const [session, setSession] = useState(0);
  // The room is set up once with the quality this device last used; changes during the call are applied to the camera directly.
  const [options] = useState(() => roomOptions(loadVideoQuality()));
  const fetchedRef = useRef(false);
  const mountedRef = useRef(true);
  const connectedRef = useRef(false);
  const rejoinsRef = useRef(0);
  const timeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const everConnectedRef = useRef(false);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (timeoutRef.current) clearTimeout(timeoutRef.current);
      // The room only goes away when the call is over, whoever ended it: mark that with a short tone.
      if (everConnectedRef.current) {
        everConnectedRef.current = false;
        callRingtone.playCallEnded();
      }
    };
  }, []);

  const fetchToken = useCallback(async (attempt = 0) => {
    if (!mountedRef.current) return;

    try {
      setIsLoading(true);
      setError(null);

      // Already fetched while ringing or when the call button was pointed at, when possible.
      const data = await takeCallToken(roomName, participantName);

      if (!mountedRef.current) return;

      // A refusal (not part of this call) will not change on retry.
      if (data.status === 403) {
        setCanRetry(false);
        setError("You're not part of this call.");
        setIsLoading(false);
        return;
      }

      if (!data.token || !data.url) {
        throw new Error(data.error || 'Invalid response from call server');
      }

      connectedRef.current = false;
      setToken(data.token);
      setLivekitUrl(data.url);
      setSession((s) => s + 1);
      setIsLoading(false);
    } catch (err: any) {
      if (!mountedRef.current) return;

      const errorMsg = err.message || 'Failed to connect to call';
      console.error(`[Call] Could not start (attempt ${attempt + 1}):`, errorMsg);

      if (attempt < MAX_TOKEN_RETRIES - 1) {
        timeoutRef.current = setTimeout(() => {
          if (mountedRef.current) fetchToken(attempt + 1);
        }, TOKEN_RETRY_DELAY * Math.pow(2, attempt));
        return;
      }

      setError("Couldn't connect to the call.");
      setIsRejoining(false);
      setIsLoading(false);
    }
  }, [roomName, participantName]);

  useEffect(() => {
    if (fetchedRef.current) return;
    fetchedRef.current = true;
    fetchToken();
  }, [fetchToken]);

  const handleRetry = useCallback(() => {
    rejoinsRef.current = 0;
    setToken(null);
    setLivekitUrl(null);
    setError(null);
    fetchToken();
  }, [fetchToken]);

  const handleConnected = useCallback(() => {
    connectedRef.current = true;
    everConnectedRef.current = true;
    setIsRejoining(false);
  }, []);

  // The call only ends when someone hangs up. A dropped connection rejoins by itself.
  const handleDisconnected = useCallback((reason?: DisconnectReason) => {
    if (!mountedRef.current || reason === DisconnectReason.CLIENT_INITIATED) return;

    if (reason === DisconnectReason.DUPLICATE_IDENTITY) {
      setCanRetry(false);
      setToken(null);
      setError('This call was opened on another device or tab.');
      return;
    }
    if (reason === DisconnectReason.ROOM_DELETED || reason === DisconnectReason.PARTICIPANT_REMOVED) {
      onDisconnect();
      return;
    }

    console.warn('[Call] Connection dropped, reason:', reason);
    setToken(null);
    if (rejoinsRef.current < MAX_AUTO_REJOINS) {
      rejoinsRef.current += 1;
      setIsRejoining(true);
      fetchToken();
    } else {
      setError('The connection was lost.');
    }
  }, [fetchToken, onDisconnect]);

  const handleRoomError = useCallback((err: Error) => {
    console.error('[Call] Room error:', err);
    // After connecting, the room recovers by itself; only a failed first connection is shown.
    if (!connectedRef.current && err.name === 'ConnectionError') {
      setToken(null);
      setError("Couldn't connect to the call.");
    }
  }, []);

  const handleDeviceFailure = useCallback(() => {
    setDeviceProblem("Your microphone or camera is blocked. Allow it in your browser so others can hear and see you.");
  }, []);

  if (isLoading) {
    return (
      <div className={cn("flex flex-col items-center justify-center h-full bg-background", className)}>
        <motion.div
          className="w-20 h-20 rounded-full bg-primary/10 flex items-center justify-center"
          animate={{ scale: [1, 1.05, 1] }}
          transition={{ duration: 1.5, repeat: Infinity }}
        >
          <Loader2 className="h-8 w-8 animate-spin text-primary" />
        </motion.div>
        <p className="mt-4 text-sm text-muted-foreground">
          {isRejoining ? 'Connection dropped. Rejoining...' : 'Connecting to call...'}
        </p>
        <Button onClick={onDisconnect} variant="outline" size="sm" className="mt-4 rounded-full px-6 gap-2">
          <PhoneOff className="w-4 h-4" /> {isRejoining ? 'Leave' : 'Cancel'}
        </Button>
      </div>
    );
  }

  if (error || !token || !livekitUrl) {
    return (
      <div className={cn("flex flex-col items-center justify-center h-full bg-background gap-4 p-4", className)}>
        <div className="w-20 h-20 rounded-full bg-destructive/10 flex items-center justify-center">
          <WifiOff className="w-8 h-8 text-destructive" />
        </div>
        <p className="text-destructive text-sm font-medium text-center max-w-xs">{error || 'Connection failed'}</p>
        {canRetry && (
          <p className="text-xs text-muted-foreground text-center max-w-xs">
            Check your internet connection and try again
          </p>
        )}
        <div className="flex gap-3">
          {canRetry && (
            <Button onClick={handleRetry} className="rounded-full px-6 gap-2">
              <RefreshCw className="w-4 h-4" /> Rejoin
            </Button>
          )}
          <Button onClick={onDisconnect} variant="outline" className="rounded-full px-6">
            Leave
          </Button>
        </div>
      </div>
    );
  }

  return (
    <LiveKitRoom
      key={session}
      token={token}
      serverUrl={livekitUrl}
      connect={true}
      audio={initialAudio}
      video={initialVideo}
      onConnected={handleConnected}
      onDisconnected={handleDisconnected}
      onError={handleRoomError}
      onMediaDeviceFailure={handleDeviceFailure}
      options={options}
      className={cn("h-full", className)}
      style={{
        background: 'hsl(var(--background))',
        '--lk-bg': 'hsl(var(--background))',
        '--lk-bg2': 'hsl(var(--card))',
        '--lk-border-color': 'hsl(var(--border))',
        '--lk-control-bar-background': 'hsl(var(--card))',
      } as React.CSSProperties}
    >
      <CallUI
        onDisconnect={onDisconnect}
        pipMode={pipMode}
        initialVideo={initialVideo}
        deviceProblem={deviceProblem}
        screenRole={screenRole}
      />
      <RoomAudioRenderer />
    </LiveKitRoom>
  );
}

// Inner component that uses LiveKit hooks (must be inside LiveKitRoom)
function CallUI({
  onDisconnect,
  pipMode,
  initialVideo,
  deviceProblem,
  screenRole,
}: {
  onDisconnect: () => void;
  pipMode: PiPMode;
  initialVideo: boolean;
  deviceProblem: string | null;
  screenRole?: 'share' | 'view';
}) {
  const room = useRoomContext();
  const participants = useParticipants();
  const { localParticipant } = useLocalParticipant();
  const cameraTracks = useTracks([Track.Source.Camera], { onlySubscribed: false });
  const screenTracks = useTracks([Track.Source.ScreenShare], { onlySubscribed: false });
  const connection = useConnectionState();
  const people = useCallPeople(participants.map((p) => p.identity));
  const [shareProblem, setShareProblem] = useState<string | null>(null);
  const screenViewRef = useRef<HTMLDivElement>(null);
  const askedForScreenRef = useRef(false);
  const askedForCameraRef = useRef(false);
  const [callDuration, setCallDuration] = useState(0);
  const [isMuted, setIsMuted] = useState(false);
  const [isCameraOff, setIsCameraOff] = useState(!initialVideo);
  const [isReconnecting, setIsReconnecting] = useState(false);
  const stageRef = useRef<HTMLDivElement>(null);
  const [stage, setStage] = useState({ width: 0, height: 0 });

  // The tiles are sized from the room actually left for them, so they stay square and never scroll.
  useLayoutEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const measure = () => setStage({ width: el.clientWidth, height: el.clientHeight });
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const timer = setInterval(() => setCallDuration((d) => d + 1), 1000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!room) return;
    const handleReconnecting = () => setIsReconnecting(true);
    const handleReconnected = () => setIsReconnecting(false);

    room.on(RoomEvent.Reconnecting, handleReconnecting);
    room.on(RoomEvent.Reconnected, handleReconnected);

    return () => {
      room.off(RoomEvent.Reconnecting, handleReconnecting);
      room.off(RoomEvent.Reconnected, handleReconnected);
    };
  }, [room]);

  useEffect(() => {
    if (localParticipant) {
      setIsMuted(!localParticipant.isMicrophoneEnabled);
      setIsCameraOff(!localParticipant.isCameraEnabled);
    }
  }, [localParticipant?.isMicrophoneEnabled, localParticipant?.isCameraEnabled]);

  const formatDuration = (seconds: number) => {
    const m = Math.floor(seconds / 60);
    const s = seconds % 60;
    return `${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
  };

  const handleToggleMute = async () => {
    try {
      await localParticipant.setMicrophoneEnabled(isMuted);
    } catch (err) {
      console.error('[Call] Failed to toggle mic:', err);
    }
  };

  const handleToggleCamera = async () => {
    try {
      if (isCameraOff) await localParticipant.setCameraEnabled(true, cameraCapture(qualityRef.current, facing), cameraPublish(qualityRef.current));
      else await localParticipant.setCameraEnabled(false);
    } catch (err) {
      console.error('[Call] Failed to toggle camera:', err);
    }
  };

  // Picture quality this person sends: a fixed choice, or Auto, which follows the connection.
  const [quality, setQuality] = useState<VideoQualityChoice>(() => loadVideoQuality());
  const qualityRef = useRef(quality);
  const [sendLevel, setSendLevel] = useState<SendLevel>('high');
  const [changingQuality, setChangingQuality] = useState(false);

  const applySendLevel = useCallback(
    (choice: VideoQualityChoice, connection: ConnectionQuality | undefined) => {
      const level = choice === 'auto' ? autoSendLevel(connection) : 'high';
      setSendLevel(level);
      const track = localParticipant?.getTrackPublication(Track.Source.Camera)?.videoTrack as LocalVideoTrack | undefined;
      try {
        track?.setPublishingQuality(SEND_LEVELS[level]);
      } catch (err) {
        console.warn('[Call] Could not adjust the picture:', err);
      }
    },
    [localParticipant],
  );

  // Auto: step the picture down when the connection weakens and back up when it recovers.
  useEffect(() => {
    if (!localParticipant) return;
    const onQuality = (connection: ConnectionQuality) => applySendLevel(qualityRef.current, connection);
    const onPublished = () => applySendLevel(qualityRef.current, localParticipant.connectionQuality);
    localParticipant.on(ParticipantEvent.ConnectionQualityChanged, onQuality);
    localParticipant.on(ParticipantEvent.LocalTrackPublished, onPublished);
    onPublished();
    return () => {
      localParticipant.off(ParticipantEvent.ConnectionQualityChanged, onQuality);
      localParticipant.off(ParticipantEvent.LocalTrackPublished, onPublished);
    };
  }, [localParticipant, applySendLevel]);

  const handleQualityChange = async (value: string) => {
    const choice = value as VideoQualityChoice;
    if (choice === qualityRef.current) return;
    const previous = qualityRef.current;
    qualityRef.current = choice;
    setQuality(choice);
    saveVideoQuality(choice);
    const running = localParticipant.getTrackPublication(Track.Source.Camera)?.track;
    // With the camera off there is nothing to change yet; the next time it turns on it uses the new choice.
    if (!running || !localParticipant.isCameraEnabled) {
      if (running) await localParticipant.unpublishTrack(running, true).catch(() => {});
      return;
    }
    // A camera that only differs in how much Auto may lower it needs no restart.
    const same = JSON.stringify(videoSettings(previous)) === JSON.stringify(videoSettings(choice));
    setChangingQuality(true);
    try {
      if (!same) {
        await localParticipant.unpublishTrack(running, true);
        await localParticipant.setCameraEnabled(true, cameraCapture(choice, facing), cameraPublish(choice));
      }
      applySendLevel(choice, localParticipant.connectionQuality);
    } catch (err) {
      console.error('[Call] Could not change the video quality:', err);
      setShareProblem("The video quality couldn't be changed. Turn your camera off and on again.");
    } finally {
      setChangingQuality(false);
    }
  };

  // A device whose browser cannot share its screen (Android phones and tablets, older iPhones) shows its camera instead.
  const [canShareScreen, setCanShareScreen] = useState(() => deviceCanShareScreen(thisDevice()));
  const handheld = isHandheld(thisDevice());
  const [facing, setFacing] = useState<'user' | 'environment'>('user');

  /** Turns the camera on facing the given way, or turns an already running camera around. */
  const showCamera = useCallback(
    async (side: 'user' | 'environment') => {
      setShareProblem(null);
      try {
        const running = localParticipant.getTrackPublication(Track.Source.Camera)?.videoTrack;
        if (running && localParticipant.isCameraEnabled) await running.restartTrack({ facingMode: side });
        else await localParticipant.setCameraEnabled(true, cameraCapture(qualityRef.current, side), cameraPublish(qualityRef.current));
        setFacing(side);
      } catch (err) {
        console.error('[Call] Camera could not be shown:', err);
        setShareProblem("Your camera couldn't be turned on. Allow the camera for this app and try again.");
      }
    },
    [localParticipant],
  );
  const isSharingScreen = !!localParticipant?.isScreenShareEnabled;

  const setScreenSharing = useCallback(
    async (on: boolean) => {
      setShareProblem(null);
      try {
        await localParticipant.setScreenShareEnabled(
          on,
          { audio: false, resolution: ScreenSharePresets.h1080fps15.resolution, contentHint: 'detail' },
          { simulcast: false },
        );
      } catch (err: any) {
        // Closing the browser's screen picker is not a fault; the button stays for another try.
        if (err?.name !== 'NotAllowedError' && err?.name !== 'AbortError') {
          console.error('[Call] Screen sharing failed:', err);
          // A browser that offers screen sharing but cannot do it gets the camera way of showing things.
          if (err?.name === 'NotSupportedError' || err?.name === 'TypeError' || (handheld && err?.name !== 'InvalidStateError')) setCanShareScreen(false);
          else setShareProblem("Your screen couldn't be shared. Try again.");
        }
      }
    },
    [localParticipant, handheld],
  );

  // In a help session, the person who asked shows the problem the moment they connect:
  // the screen picker where the device has one, the back camera where it does not.
  useEffect(() => {
    if (screenRole !== 'share' || connection !== ConnectionState.Connected) return;
    if (canShareScreen) {
      if (askedForScreenRef.current) return;
      askedForScreenRef.current = true;
      setScreenSharing(true);
    } else {
      if (askedForCameraRef.current) return;
      askedForCameraRef.current = true;
      showCamera('environment');
    }
  }, [screenRole, canShareScreen, connection, setScreenSharing, showCamera]);

  // Someone else's screen fills the window; your own is not shown back to you.
  const sharedScreen = screenTracks.find(
    (t) => isTrackReference(t) && !t.participant.isLocal && !t.publication.isMuted && t.publication.isSubscribed,
  );
  // A helper whose person has no screen to share sees that person's camera just as large.
  const shownCamera =
    !sharedScreen && screenRole === 'view'
      ? cameraTracks.find(
          (t) => isTrackReference(t) && !t.participant.isLocal && !t.publication.isMuted && t.publication.isSubscribed,
        )
      : undefined;
  const shown = sharedScreen ?? shownCamera;
  const shownKind = sharedScreen ? 'screen' : 'camera';
  const sharerName = shown ? callPerson(people[shown.participant.identity], shown.participant.name).name : '';
  const canGoFullscreen = typeof document !== 'undefined' && !!document.fullscreenEnabled;

  const handleEndCall = () => {
    try {
      room.disconnect();
    } catch (err) {
      console.error('[Call] Error during disconnect:', err);
    }
    onDisconnect();
  };

  // A person's camera picture, when it is on and reaching us.
  const videoFor = (identity: string) =>
    cameraTracks.find(
      (t) =>
        t.participant.identity === identity &&
        isTrackReference(t) &&
        !t.publication.isMuted &&
        (t.participant.isLocal || t.publication.isSubscribed),
    );

  const remoteParticipants = participants.filter((p) => !p.isLocal);
  const isCompact = pipMode === 'mini' || pipMode === 'small';
  const grid = callGrid(participants.length, stage.width, stage.height);

  return (
    <div className="flex flex-col h-full relative overflow-hidden">
      <AnimatePresence>
        {isReconnecting && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            className="relative z-20 bg-yellow-500/10 border-b border-yellow-500/20 px-4 py-2 flex items-center justify-center gap-2"
          >
            <Loader2 className="w-3 h-3 animate-spin text-yellow-500" />
            <span className="text-xs text-yellow-500 font-medium">Reconnecting...</span>
          </motion.div>
        )}
      </AnimatePresence>

      {deviceProblem && (
        <div className="relative z-20 bg-destructive/10 border-b border-destructive/20 px-4 py-2 text-center">
          <span className="text-xs text-destructive font-medium">{deviceProblem}</span>
        </div>
      )}

      {/* Browsers can block sound until a tap; this button only shows when that happens. */}
      <StartAudio
        label="Tap to turn on sound"
        className="relative z-20 w-full bg-primary text-primary-foreground text-xs font-medium py-2"
      />

      {!isCompact && (
        <div className="relative z-10 flex items-center justify-between px-4 py-2">
          <div className="flex items-center gap-2">
            <div className={cn("w-2 h-2 rounded-full animate-pulse", isReconnecting ? "bg-yellow-500" : "bg-green-500")} />
            <span className="text-xs text-muted-foreground font-mono">{formatDuration(callDuration)}</span>
          </div>
          <span className="text-xs text-muted-foreground">
            {participants.length} participant{participants.length !== 1 ? 's' : ''}
          </span>
        </div>
      )}

      {screenRole === 'share' && !isCompact && (
        <div className="relative z-20 mx-3 mb-1 flex flex-wrap items-center justify-center gap-x-3 gap-y-2 rounded-xl border border-border/50 bg-card/80 px-3 py-2 text-center" data-testid="share-prompt">
          {!canShareScreen ? (
            isCameraOff ? (
              <>
                <span className="text-xs text-muted-foreground">Show the problem with your camera so your helper can see it.</span>
                <Button size="sm" className="h-10 gap-1.5" onClick={() => showCamera('environment')}>
                  <Camera className="h-4 w-4" /> Show with camera
                </Button>
              </>
            ) : (
              <>
                <span className="text-xs font-medium text-foreground">Your helper can see your camera. Point it at the problem.</span>
                <Button
                  size="sm"
                  variant="outline"
                  className="h-10 gap-1.5"
                  onClick={() => showCamera(facing === 'user' ? 'environment' : 'user')}
                >
                  <SwitchCamera className="h-4 w-4" /> Switch camera
                </Button>
              </>
            )
          ) : isSharingScreen ? (
            <>
              <span className="text-xs font-medium text-foreground">Your helper can see your screen.</span>
              <Button size="sm" variant="outline" className="h-8 gap-1.5" onClick={() => setScreenSharing(false)}>
                <MonitorOff className="h-3.5 w-3.5" /> Stop sharing
              </Button>
            </>
          ) : (
            <>
              <span className="text-xs text-muted-foreground">Share your screen so your helper can see the problem.</span>
              <Button size="sm" className="h-8 gap-1.5" onClick={() => setScreenSharing(true)}>
                <MonitorUp className="h-3.5 w-3.5" /> Share my screen
              </Button>
            </>
          )}
        </div>
      )}

      {shareProblem && (
        <div className="relative z-20 px-4 pb-1 text-center text-xs font-medium text-destructive">{shareProblem}</div>
      )}

      <div className="flex-1 min-h-0 relative z-10">
        {shown && isTrackReference(shown) && (
          <div
            ref={screenViewRef}
            data-testid="shared-screen"
            data-shown={shownKind}
            className="absolute inset-2 overflow-hidden rounded-xl bg-black touch-none"
          >
            {/* Pinch, scroll or double-tap to zoom in on small text; drag to move around. */}
            <TransformWrapper minScale={1} maxScale={6} doubleClick={{ mode: 'toggle', step: 1.5 }} wheel={{ step: 0.15 }}>
              <TransformComponent wrapperStyle={{ width: '100%', height: '100%' }} contentStyle={{ width: '100%', height: '100%' }}>
                <VideoTrack trackRef={shown} className="h-full w-full object-contain" />
              </TransformComponent>
            </TransformWrapper>
            <div className="pointer-events-none absolute left-2 bottom-2 max-w-[calc(100%-4rem)] truncate rounded-md bg-black/60 px-2 py-1 text-xs font-medium text-white">
              {sharerName}'s {shownKind}
            </div>
            {canGoFullscreen && (
              <Button
                size="icon"
                variant="secondary"
                aria-label="Show full size"
                className="absolute right-2 bottom-2 h-10 w-10 rounded-full bg-black/60 text-white hover:bg-black/80"
                onClick={() => {
                  if (document.fullscreenElement) document.exitFullscreen?.();
                  else screenViewRef.current?.requestFullscreen?.().catch(() => {});
                }}
              >
                <Maximize2 className="h-4 w-4" />
              </Button>
            )}
          </div>
        )}
        <div ref={stageRef} className={cn("absolute inset-3 flex items-center justify-center", shown && "invisible")}>
          <div
            className="flex flex-wrap justify-center content-center"
            style={{ gap: CALL_TILE_GAP, width: grid.cols * grid.size + CALL_TILE_GAP * (grid.cols - 1) }}
          >
            <AnimatePresence mode="popLayout">
              {participants.map((participant) => {
                const isSpeaking = participant.isSpeaking;
                const person = callPerson(people[participant.identity], participant.name);
                const name = person.name;
                const hasMic = participant.isMicrophoneEnabled;
                const video = videoFor(participant.identity);
                const label = `${name}${participant.isLocal ? ' (You)' : ''}`;
                const avatar = Math.round(Math.max(28, Math.min(112, grid.size * 0.38)));
                const roomy = grid.size >= 120;

                return (
                  <motion.div
                    key={participant.isLocal ? 'local' : participant.identity}
                    layout
                    initial={{ opacity: 0, scale: 0.9 }}
                    animate={{ opacity: 1, scale: 1 }}
                    exit={{ opacity: 0, scale: 0.9 }}
                    data-testid="call-tile"
                    aria-label={label}
                    style={{ width: grid.size, height: grid.size }}
                    className={cn(
                      "relative shrink-0 flex items-center justify-center overflow-hidden transition-shadow",
                      roomy ? "rounded-2xl" : "rounded-xl",
                      "bg-gradient-to-br from-card to-muted/40 border border-border/40",
                      isSpeaking && "border-primary shadow-[0_0_0_2px_hsl(var(--primary)),0_0_28px_-6px_hsl(var(--primary)/0.7)]",
                    )}
                  >
                    {video && isTrackReference(video) ? (
                      <VideoTrack
                        trackRef={video}
                        className="absolute inset-0 w-full h-full object-cover"
                        style={participant.isLocal && facing === 'user' ? { transform: 'scaleX(-1)' } : undefined}
                      />
                    ) : (
                      <div className="relative">
                        <Avatar className="border-2 border-border/50" style={{ width: avatar, height: avatar }}>
                          {person.avatarUrl && <AvatarImage src={person.avatarUrl} alt="" className="object-cover" />}
                          <AvatarFallback className="bg-primary/15 text-primary font-semibold" style={{ fontSize: Math.round(avatar * 0.36) }}>
                            {callInitials(name)}
                          </AvatarFallback>
                        </Avatar>
                        {isSpeaking && (
                          <motion.div
                            className="absolute inset-[-5px] rounded-full border-2 border-primary/60"
                            animate={{ scale: [1, 1.12, 1], opacity: [0.7, 0.2, 0.7] }}
                            transition={{ duration: 1.2, repeat: Infinity }}
                          />
                        )}
                      </div>
                    )}

                    {roomy ? (
                      <div className="absolute left-2 bottom-2 max-w-[calc(100%-1rem)] flex items-center gap-1.5 rounded-md bg-black/55 px-2 py-1 backdrop-blur-sm">
                        {!hasMic && <MicOff className="w-3 h-3 shrink-0 text-red-400" />}
                        <span className="text-xs text-white font-medium truncate">{label}</span>
                      </div>
                    ) : (
                      !hasMic && (
                        <div className="absolute right-1 bottom-1 w-5 h-5 bg-destructive rounded-full flex items-center justify-center">
                          <MicOff className="w-3 h-3 text-white" />
                        </div>
                      )
                    )}
                  </motion.div>
                );
              })}
            </AnimatePresence>
          </div>
        </div>
      </div>

      {screenRole === 'view' && remoteParticipants.length > 0 && !shown && (
        <div className="relative z-10 shrink-0 flex items-center justify-center gap-2 pt-1 text-xs text-muted-foreground">
          <Loader2 className="w-3 h-3 animate-spin" />
          Connected. Waiting for them to show their screen or camera...
        </div>
      )}

      {remoteParticipants.length === 0 && (
        <div className="relative z-10 shrink-0 flex items-center justify-center gap-2 pt-1 text-xs text-muted-foreground">
          <Loader2 className="w-3 h-3 animate-spin" />
          Waiting for others to join...
        </div>
      )}

      <div className={cn("relative z-10 flex items-center justify-center gap-2 sm:gap-4 px-2 pb-6 pt-3", isCompact && "pb-3 pt-2 gap-3")}>
        <Button
          onClick={handleToggleMute}
          variant="outline"
          size="icon"
          aria-label={isMuted ? 'Unmute microphone' : 'Mute microphone'}
          className={cn(
            "rounded-full transition-all",
            isCompact ? "h-10 w-10" : "h-12 w-12 sm:h-14 sm:w-14",
            isMuted ? "bg-muted/80 text-muted-foreground border-border/50" : "bg-card/80 text-foreground border-border/30 hover:bg-card",
          )}
        >
          {isMuted ? <MicOff className={isCompact ? "w-4 h-4" : "w-5 h-5"} /> : <Mic className={isCompact ? "w-4 h-4" : "w-5 h-5"} />}
        </Button>

        <Button
          onClick={handleToggleCamera}
          variant="outline"
          size="icon"
          aria-label={isCameraOff ? 'Turn camera on' : 'Turn camera off'}
          className={cn(
            "rounded-full transition-all",
            isCompact ? "h-10 w-10" : "h-12 w-12 sm:h-14 sm:w-14",
            isCameraOff ? "bg-muted/80 text-muted-foreground border-border/50" : "bg-card/80 text-foreground border-border/30 hover:bg-card",
          )}
        >
          {isCameraOff ? <VideoOff className={isCompact ? "w-4 h-4" : "w-5 h-5"} /> : <Video className={isCompact ? "w-4 h-4" : "w-5 h-5"} />}
        </Button>

        {handheld && !isCameraOff && (
          <Button
            onClick={() => showCamera(facing === 'user' ? 'environment' : 'user')}
            variant="outline"
            size="icon"
            aria-label="Switch camera"
            className={cn("rounded-full bg-card/80 text-foreground border-border/30 hover:bg-card", isCompact ? "h-10 w-10" : "h-12 w-12 sm:h-14 sm:w-14")}
          >
            <SwitchCamera className={isCompact ? "w-4 h-4" : "w-5 h-5"} />
          </Button>
        )}

        {canShareScreen && (
          <Button
            onClick={() => setScreenSharing(!isSharingScreen)}
            variant="outline"
            size="icon"
            aria-label={isSharingScreen ? 'Stop sharing screen' : 'Share screen'}
            className={cn(
              "rounded-full transition-all",
              isCompact ? "h-10 w-10" : "h-12 w-12 sm:h-14 sm:w-14",
              isSharingScreen ? "bg-primary text-primary-foreground border-primary hover:bg-primary/90" : "bg-card/80 text-foreground border-border/30 hover:bg-card",
            )}
          >
            {isSharingScreen ? <MonitorOff className={isCompact ? "w-4 h-4" : "w-5 h-5"} /> : <MonitorUp className={isCompact ? "w-4 h-4" : "w-5 h-5"} />}
          </Button>
        )}

        {pipMode !== 'mini' && (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                variant="outline"
                size="icon"
                aria-label="Video quality"
                disabled={changingQuality}
                className={cn("rounded-full bg-card/80 text-foreground border-border/30 hover:bg-card", isCompact ? "h-10 w-10" : "h-12 w-12 sm:h-14 sm:w-14")}
              >
                {changingQuality ? (
                  <Loader2 className={cn("animate-spin", isCompact ? "w-4 h-4" : "w-5 h-5")} />
                ) : (
                  <SlidersHorizontal className={isCompact ? "w-4 h-4" : "w-5 h-5"} />
                )}
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent side="top" align="center" className="w-64">
              <DropdownMenuLabel>Video quality you send</DropdownMenuLabel>
              <DropdownMenuSeparator />
              <DropdownMenuRadioGroup value={quality} onValueChange={handleQualityChange}>
                {VIDEO_QUALITY_CHOICES.map((choice) => (
                  <DropdownMenuRadioItem key={choice} value={choice} className="min-h-11 items-start py-2">
                    <span className="flex flex-col">
                      <span className="text-sm font-medium">{videoQualityLabel(choice)}</span>
                      <span className="text-xs text-muted-foreground">
                        {choice === 'auto' && quality === 'auto' && !isCameraOff ? sendLevelNote(sendLevel) : videoQualityHint(choice)}
                      </span>
                    </span>
                  </DropdownMenuRadioItem>
                ))}
              </DropdownMenuRadioGroup>
            </DropdownMenuContent>
          </DropdownMenu>
        )}

        <Button
          onClick={handleEndCall}
          size="icon"
          aria-label="End call"
          className={cn("rounded-full bg-red-500 hover:bg-red-600 text-white shadow-lg shadow-red-500/20", isCompact ? "h-10 w-10" : "h-12 w-12 sm:h-14 sm:w-14")}
        >
          <PhoneOff className={isCompact ? "w-4 h-4" : "w-5 h-5"} />
        </Button>
      </div>
    </div>
  );
}
