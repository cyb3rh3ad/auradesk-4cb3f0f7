import { useState, useEffect, useLayoutEffect, useCallback, useRef } from 'react';
import {
  LiveKitRoom,
  useRoomContext,
  useParticipants,
  useLocalParticipant,
  useTracks,
  isTrackReference,
  VideoTrack,
  RoomAudioRenderer,
  StartAudio,
} from '@livekit/components-react';
import '@livekit/components-styles';
import { RoomEvent, Track, DisconnectReason, VideoPresets, type RoomOptions } from 'livekit-client';
import { takeCallToken } from '@/lib/callConnection';
import { callGrid, CALL_TILE_GAP } from '@/lib/callGrid';
import { Button } from '@/components/ui/button';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { useCallPeople } from '@/hooks/useCallPeople';
import { callPerson, callInitials } from '@/lib/callPeople';
import { Mic, MicOff, PhoneOff, Loader2, Video, VideoOff, RefreshCw, WifiOff } from 'lucide-react';
import { cn } from '@/lib/utils';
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
}

const MAX_TOKEN_RETRIES = 3;
const TOKEN_RETRY_DELAY = 1500;
/** How many times a dropped call rejoins by itself before asking the person. */
const MAX_AUTO_REJOINS = 3;

// Tuned for low delay on weak connections: quality adapts per viewer, silence is not sent,
// and audio carries redundancy so short packet loss does not cut words.
const ROOM_OPTIONS: RoomOptions = {
  adaptiveStream: true,
  dynacast: true,
  disconnectOnPageLeave: true,
  audioCaptureDefaults: {
    echoCancellation: true,
    noiseSuppression: true,
    autoGainControl: true,
  },
  videoCaptureDefaults: {
    resolution: VideoPresets.h720.resolution,
  },
  publishDefaults: {
    dtx: true,
    red: true,
    simulcast: true,
    videoCodec: 'vp8',
  },
};

export function LiveKitCallRoom({
  roomName,
  participantName,
  onDisconnect,
  className,
  initialVideo = false,
  initialAudio = true,
  isHost = false,
  pipMode = 'full',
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
  const fetchedRef = useRef(false);
  const mountedRef = useRef(true);
  const connectedRef = useRef(false);
  const rejoinsRef = useRef(0);
  const timeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (timeoutRef.current) clearTimeout(timeoutRef.current);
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
      options={ROOM_OPTIONS}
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
}: {
  onDisconnect: () => void;
  pipMode: PiPMode;
  initialVideo: boolean;
  deviceProblem: string | null;
}) {
  const room = useRoomContext();
  const participants = useParticipants();
  const { localParticipant } = useLocalParticipant();
  const cameraTracks = useTracks([Track.Source.Camera], { onlySubscribed: false });
  const people = useCallPeople(participants.map((p) => p.identity));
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
      await localParticipant.setCameraEnabled(isCameraOff);
    } catch (err) {
      console.error('[Call] Failed to toggle camera:', err);
    }
  };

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

      <div className="flex-1 min-h-0 relative z-10">
        <div ref={stageRef} className="absolute inset-3 flex items-center justify-center">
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
                        style={participant.isLocal ? { transform: 'scaleX(-1)' } : undefined}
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

      {remoteParticipants.length === 0 && (
        <div className="relative z-10 shrink-0 flex items-center justify-center gap-2 pt-1 text-xs text-muted-foreground">
          <Loader2 className="w-3 h-3 animate-spin" />
          Waiting for others to join...
        </div>
      )}

      <div className={cn("relative z-10 flex items-center justify-center gap-4 pb-6 pt-3", isCompact && "pb-3 pt-2 gap-3")}>
        <Button
          onClick={handleToggleMute}
          variant="outline"
          size="icon"
          aria-label={isMuted ? 'Unmute microphone' : 'Mute microphone'}
          className={cn(
            "rounded-full transition-all",
            isCompact ? "h-10 w-10" : "h-14 w-14",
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
            isCompact ? "h-10 w-10" : "h-14 w-14",
            isCameraOff ? "bg-muted/80 text-muted-foreground border-border/50" : "bg-card/80 text-foreground border-border/30 hover:bg-card",
          )}
        >
          {isCameraOff ? <VideoOff className={isCompact ? "w-4 h-4" : "w-5 h-5"} /> : <Video className={isCompact ? "w-4 h-4" : "w-5 h-5"} />}
        </Button>

        <Button
          onClick={handleEndCall}
          size="icon"
          aria-label="End call"
          className={cn("rounded-full bg-red-500 hover:bg-red-600 text-white shadow-lg shadow-red-500/20", isCompact ? "h-10 w-10" : "h-14 w-14")}
        >
          <PhoneOff className={isCompact ? "w-4 h-4" : "w-5 h-5"} />
        </Button>
      </div>
    </div>
  );
}
