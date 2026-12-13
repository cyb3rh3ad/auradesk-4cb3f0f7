import { helpAnswerNote, thisDevice } from '@/lib/screenShare';
import React, { createContext, useContext, useState, useEffect, useCallback, useRef } from 'react';
import { useSearchParams } from 'react-router-dom';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/hooks/use-toast';
import { IncomingCallDialog } from '@/components/chat/IncomingCallDialog';
import { getSupabaseFunctionsUrl } from '@/lib/supabase-config';
import {
  CallSignal,
  DEVICE_ID,
  RING_INTERVAL_MS,
  MAX_RINGS,
  INVITE_STALE_MS,
  ANSWER_WAIT_MS,
  callUserTopic,
  shouldEndForEveryone,
  teamCallKey,
  callRoomName,
  helpCallKey,
  helpRequestId,
  helpRoomName,
} from '@/lib/callSignals';
import { ANSWER_PARAM } from '@/lib/notificationRoutes';
import { prefetchCallToken, callParticipantName } from '@/lib/callConnection';
import { CallOutcome, callOutcome, callSeconds, encodeCallLog } from '@/lib/callLog';

interface CallInvitation {
  callerId: string;
  callerName: string;
  callerAvatar: string | null;
  conversationId: string;
  conversationName: string;
  isVideo: boolean;
  isGroup: boolean;
  memberIds: string[];
  roomName?: string;
  receivedAt: number;
}

interface ActiveCall {
  conversationId: string;
  conversationName: string;
  isVideo: boolean;
  isCaller: boolean;
  isGroup: boolean;
  peerIds: string[];
  roomName?: string;
}

interface CallContextType {
  startCall: (conversationId: string, conversationName: string, isVideo: boolean) => Promise<void>;
  startTeamCall: (teamId: string, teamName: string, isVideo: boolean) => Promise<void>;
  /** The helper connects to the person who asked: voice plus that person's screen. */
  startHelpCall: (requestId: string, requesterId: string, title: string) => Promise<void>;
  /** Call when a chat call is about to be started (pointing at the call button), so it connects faster. */
  prepareCall: (conversationId: string) => void;
  endCurrentCall: () => void;
  activeCall: ActiveCall | null;
}

const CallContext = createContext<CallContextType | null>(null);

export const useCall = () => {
  const context = useContext(CallContext);
  if (!context) {
    throw new Error('useCall must be used within a CallProvider');
  }
  return context;
};

type Channel = ReturnType<typeof supabase.channel>;

export const CallProvider = ({ children }: { children: React.ReactNode }) => {
  const { user } = useAuth();
  const { toast } = useToast();
  const [incomingCall, setIncomingCallState] = useState<CallInvitation | null>(null);
  const [activeCall, setActiveCallState] = useState<ActiveCall | null>(null);

  // Refs mirror state so realtime handlers and timers always see the latest values.
  const activeCallRef = useRef<ActiveCall | null>(null);
  const incomingRef = useRef<CallInvitation | null>(null);
  const answeredRef = useRef(false);
  const answeredAtRef = useRef<number | null>(null);
  const ringIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const ownChannelRef = useRef<Channel | null>(null);
  const sendChannelsRef = useRef<Map<string, Channel>>(new Map());

  const setActiveCall = useCallback((call: ActiveCall | null) => {
    // When a help session ends, however it ends, its request is closed.
    const helpId = call ? null : helpRequestId(activeCallRef.current?.conversationId);
    if (helpId) {
      supabase
        .from('help_requests')
        .update({ status: 'resolved', resolved_at: new Date().toISOString() })
        .eq('id', helpId)
        .eq('status', 'accepted')
        .then(({ error }) => {
          if (error) console.error('[Help] Could not close the help request:', error);
        });
    }
    activeCallRef.current = call;
    setActiveCallState(call);
  }, []);

  const setIncomingCall = useCallback((call: CallInvitation | null) => {
    incomingRef.current = call;
    setIncomingCallState(call);
  }, []);

  // The caller leaves one entry in the conversation when a call finishes, so missed and past calls
  // stay visible there. Team calls have no conversation and leave none.
  const logCall = useCallback(
    (call: ActiveCall, outcome: CallOutcome) => {
      const seconds = outcome === 'completed' ? callSeconds(answeredAtRef.current, Date.now()) : 0;
      answeredAtRef.current = null;
      if (!user || !call.isCaller || call.roomName) return;
      supabase
        .from('messages')
        .insert({
          conversation_id: call.conversationId,
          sender_id: user.id,
          content: encodeCallLog({ isVideo: call.isVideo, outcome, seconds }),
        })
        .then(({ error }) => {
          if (error) console.error('[Call] Could not save the call to the chat:', error);
        });
    },
    [user?.id],
  );

  const stopRinging = useCallback(() => {
    if (ringIntervalRef.current) {
      clearInterval(ringIntervalRef.current);
      ringIntervalRef.current = null;
    }
  }, []);

  // Each person listens on one channel of their own, so a call rings for any conversation,
  // including ones created after the app was opened. Signals are delivered over HTTP.
  const sendSignal = useCallback(
    async (userIds: string[], signal: Omit<CallSignal, 'fromUserId' | 'deviceId'>) => {
      if (!user) return;
      const full: CallSignal = { ...signal, fromUserId: user.id, deviceId: DEVICE_ID };
      await Promise.all(
        [...new Set(userIds)].map(async (id) => {
          try {
            let channel = id === user.id ? ownChannelRef.current : sendChannelsRef.current.get(id);
            if (!channel) {
              channel = supabase.channel(callUserTopic(id));
              sendChannelsRef.current.set(id, channel);
            }
            await channel.httpSend('call', full);
          } catch (e) {
            console.error('[Call] Failed to send', signal.type, e);
          }
        }),
      );
    },
    [user?.id],
  );

  const handleSignal = (signal: CallSignal) => {
    if (!user || !signal || signal.deviceId === DEVICE_ID) return;
    const active = activeCallRef.current;
    const incoming = incomingRef.current;
    const fromMe = signal.fromUserId === user.id;

    switch (signal.type) {
      case 'invitation':
        if (fromMe || active) return;
        // Get ready to join while it rings, so answering connects straight away.
        prefetchCallToken(callRoomName(signal), callParticipantName(user.email));
        setIncomingCall({
          callerId: signal.fromUserId,
          callerName: signal.callerName || 'Someone',
          callerAvatar: signal.callerAvatar ?? null,
          conversationId: signal.conversationId,
          conversationName: signal.conversationName || 'Call',
          isVideo: !!signal.isVideo,
          isGroup: !!signal.isGroup,
          memberIds: signal.memberIds || [],
          roomName: signal.roomName,
          receivedAt: Date.now(),
        });
        break;

      case 'cancelled':
        if (incoming?.conversationId === signal.conversationId) setIncomingCall(null);
        break;

      case 'ended':
        if (incoming?.conversationId === signal.conversationId) setIncomingCall(null);
        if (active?.conversationId === signal.conversationId && !active.isGroup) {
          stopRinging();
          logCall(active, callOutcome({ answered: answeredRef.current }));
          answeredRef.current = false;
          setActiveCall(null);
          toast({ title: 'Call ended' });
        }
        break;

      case 'accepted':
        if (fromMe) {
          // Answered on another of my devices: stop ringing here.
          if (incoming?.conversationId === signal.conversationId) setIncomingCall(null);
          return;
        }
        if (active?.conversationId === signal.conversationId) {
          answeredRef.current = true;
          if (!answeredAtRef.current) answeredAtRef.current = Date.now();
          stopRinging();
        }
        break;

      case 'declined':
        if (fromMe) {
          if (incoming?.conversationId === signal.conversationId) setIncomingCall(null);
          return;
        }
        if (
          active?.conversationId === signal.conversationId &&
          active.isCaller &&
          !active.isGroup &&
          !answeredRef.current
        ) {
          stopRinging();
          logCall(active, callOutcome({ answered: false, declined: true }));
          setActiveCall(null);
          toast({ title: 'Call declined' });
        }
        break;
    }
  };
  const handleSignalRef = useRef(handleSignal);
  handleSignalRef.current = handleSignal;

  useEffect(() => {
    if (!user) return;

    const channel = supabase.channel(callUserTopic(user.id), {
      config: { broadcast: { self: false } },
    });
    channel
      .on('broadcast', { event: 'call' }, ({ payload }) => handleSignalRef.current(payload as CallSignal))
      .subscribe((status) => console.log('[Call] Listening for calls:', status));
    ownChannelRef.current = channel;

    return () => {
      supabase.removeChannel(channel);
      ownChannelRef.current = null;
      sendChannelsRef.current.forEach((c) => supabase.removeChannel(c));
      sendChannelsRef.current.clear();
      stopRinging();
    };
  }, [user?.id, stopRinging]);

  // An incoming call disappears by itself when the caller stops ringing (closed tab, lost connection).
  useEffect(() => {
    if (!incomingCall) return;
    const timer = setInterval(() => {
      const current = incomingRef.current;
      if (current && Date.now() - current.receivedAt > INVITE_STALE_MS) setIncomingCall(null);
    }, 1000);
    return () => clearInterval(timer);
  }, [incomingCall?.conversationId, setIncomingCall]);

  // Push notification for people whose app is closed or in the background.
  const sendCallPushNotification = useCallback(
    async (userIds: string[], conversationId: string, callerId: string, callerName: string, conversationName: string, isVideo: boolean) => {
      if (userIds.length === 0) return;
      try {
        const { data: { session } } = await supabase.auth.getSession();
        if (!session) return;

        await fetch(`${getSupabaseFunctionsUrl()}/send-push-notification`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${session.access_token}`,
          },
          body: JSON.stringify({
            userIds,
            title: `Incoming ${isVideo ? 'Video' : 'Voice'} Call`,
            body: `${callerName} is calling you`,
            type: 'call',
            data: { type: 'call', conversationId, conversationName, callerId, callerName, isVideo: String(isVideo) },
          }),
        });
      } catch (error) {
        console.error('[Call] Push notification failed:', error);
      }
    },
    [],
  );

  // Shared by one-to-one, group and team calls: opens the call window, then rings everyone else.
  const beginCall = useCallback(
    async (
      key: string,
      name: string,
      isVideo: boolean,
      roomName: string | undefined,
      loadMembers: () => Promise<{ memberIds: string[]; isGroup: boolean | null }>,
    ) => {
      if (!user || activeCallRef.current) return;

      // Open the call window right away; the details below arrive a moment later.
      answeredRef.current = false;
      answeredAtRef.current = null;
      setIncomingCall(null);
      setActiveCall({ conversationId: key, conversationName: name, isVideo, isCaller: true, isGroup: !!roomName, peerIds: [], roomName });

      const [members, profileRes] = await Promise.all([
        loadMembers(),
        supabase.from('profiles').select('full_name, avatar_url, email').eq('id', user.id).maybeSingle(),
      ]);

      // Hung up while we were loading.
      if (activeCallRef.current?.conversationId !== key) return;

      const memberIds = members.memberIds;
      const peerIds = memberIds.filter((id) => id !== user.id);
      const isGroup = members.isGroup ?? peerIds.length > 1;
      const callerName = profileRes.data?.full_name || profileRes.data?.email || 'Unknown';

      setActiveCall({ conversationId: key, conversationName: name, isVideo, isCaller: true, isGroup, peerIds, roomName });

      const invitation = {
        type: 'invitation' as const,
        conversationId: key,
        roomName,
        callerName,
        callerAvatar: profileRes.data?.avatar_url ?? null,
        conversationName: name,
        isVideo,
        isGroup,
        memberIds,
      };

      sendSignal(peerIds, invitation);
      sendCallPushNotification(peerIds, key, user.id, callerName, name, isVideo);

      // Keep ringing until someone answers.
      let rings = 0;
      stopRinging();
      ringIntervalRef.current = setInterval(() => {
        const current = activeCallRef.current;
        if (!current || current.conversationId !== key || answeredRef.current) {
          stopRinging();
          return;
        }
        rings++;
        if (rings >= MAX_RINGS) {
          stopRinging();
          sendSignal(peerIds, { type: 'cancelled', conversationId: key });
          if (!isGroup) {
            logCall(current, callOutcome({ answered: false }));
            setActiveCall(null);
            toast({ title: 'No answer', description: `${name} didn't pick up.` });
          }
          return;
        }
        sendSignal(peerIds, invitation);
      }, RING_INTERVAL_MS);
    },
    [user, sendSignal, sendCallPushNotification, stopRinging, setActiveCall, setIncomingCall, toast, logCall],
  );

  const startCall = useCallback(
    (conversationId: string, conversationName: string, isVideo: boolean) =>
      beginCall(conversationId, conversationName, isVideo, undefined, async () => {
        const [membersRes, convRes] = await Promise.all([
          supabase.from('conversation_members').select('user_id').eq('conversation_id', conversationId),
          supabase.from('conversations').select('is_group').eq('id', conversationId).maybeSingle(),
        ]);
        return { memberIds: (membersRes.data || []).map((m) => m.user_id), isGroup: convRes.data?.is_group ?? null };
      }),
    [beginCall],
  );

  // A team call is always a group call in the team's own room.
  const startTeamCall = useCallback(
    (teamId: string, teamName: string, isVideo: boolean) =>
      beginCall(teamCallKey(teamId), teamName, isVideo, `team-call-${teamId}`, async () => {
        const { data } = await supabase.from('team_members').select('user_id').eq('team_id', teamId);
        return { memberIds: (data || []).map((m) => m.user_id), isGroup: true };
      }),
    [beginCall],
  );

  const startHelpCall = useCallback(
    (requestId: string, requesterId: string, title: string) =>
      beginCall(helpCallKey(requestId), `Help: ${title}`, false, helpRoomName(requestId), async () => ({
        memberIds: [user?.id, requesterId].filter(Boolean) as string[],
        isGroup: false,
      })),
    [beginCall, user?.id],
  );

  const prepareCall = useCallback(
    (conversationId: string) => {
      if (user && !activeCallRef.current) prefetchCallToken(callRoomName({ conversationId }), callParticipantName(user.email));
    },
    [user?.id, user?.email],
  );

  const endCurrentCall = useCallback(() => {
    stopRinging();
    const current = activeCallRef.current;
    if (current) {
      if (current.isCaller && !answeredRef.current) {
        sendSignal(current.peerIds, { type: 'cancelled', conversationId: current.conversationId });
      }
      if (shouldEndForEveryone(current.isGroup)) {
        sendSignal(current.peerIds, { type: 'ended', conversationId: current.conversationId });
      }
      logCall(current, callOutcome({ answered: answeredRef.current }));
    }
    answeredRef.current = false;
    setActiveCall(null);
    setIncomingCall(null);
  }, [sendSignal, stopRinging, setActiveCall, setIncomingCall, logCall]);

  const handleAcceptCall = useCallback(() => {
    const call = incomingRef.current;
    if (!call || !user) return;

    answeredRef.current = true;
    sendSignal([call.callerId, user.id], { type: 'accepted', conversationId: call.conversationId });

    setActiveCall({
      conversationId: call.conversationId,
      // In a one-to-one call, the caller's name is the title on the receiving side.
      conversationName: call.isGroup || helpRequestId(call.conversationId) ? call.conversationName : call.callerName,
      isVideo: call.isVideo,
      isCaller: false,
      isGroup: call.isGroup,
      peerIds: call.isGroup ? call.memberIds.filter((id) => id !== user.id) : [call.callerId],
      roomName: call.roomName,
    });
    setIncomingCall(null);
  }, [user, sendSignal, setActiveCall, setIncomingCall]);

  // "Answer" on a notification: join that call if it is ringing or rings shortly, otherwise say so.
  const [searchParams, setSearchParams] = useSearchParams();
  const answerParam = searchParams.get(ANSWER_PARAM);
  const [answerRequest, setAnswerRequest] = useState<{ key: string; until: number } | null>(null);

  useEffect(() => {
    if (!answerParam) return;
    setAnswerRequest({ key: answerParam, until: Date.now() + ANSWER_WAIT_MS });
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      next.delete(ANSWER_PARAM);
      return next;
    }, { replace: true });
  }, [answerParam, setSearchParams]);

  useEffect(() => {
    if (!answerRequest) return;
    if (activeCall) {
      setAnswerRequest(null);
      return;
    }
    if (incomingCall?.conversationId === answerRequest.key) {
      setAnswerRequest(null);
      handleAcceptCall();
      return;
    }
    const timer = setTimeout(() => {
      setAnswerRequest(null);
      toast({ title: 'That call has ended', description: 'It stopped ringing before the app opened, so there was nothing to join.' });
    }, Math.max(0, answerRequest.until - Date.now()));
    return () => clearTimeout(timer);
  }, [answerRequest, incomingCall?.conversationId, activeCall, handleAcceptCall, toast]);

  const handleDeclineCall = useCallback(() => {
    const call = incomingRef.current;
    if (call && user) {
      sendSignal([call.callerId, user.id], { type: 'declined', conversationId: call.conversationId });
    }
    setIncomingCall(null);
  }, [user, sendSignal, setIncomingCall]);

  return (
    <CallContext.Provider value={{ startCall, startTeamCall, startHelpCall, prepareCall, endCurrentCall, activeCall }}>
      {children}

      <IncomingCallDialog
        open={!!incomingCall && !activeCall}
        callerName={incomingCall ? (incomingCall.roomName && !helpRequestId(incomingCall.conversationId) ? `${incomingCall.callerName} · ${incomingCall.conversationName}` : incomingCall.callerName) : ''}
        callerAvatar={incomingCall?.callerAvatar}
        isVideo={incomingCall?.isVideo || false}
        note={helpRequestId(incomingCall?.conversationId) ? helpAnswerNote(thisDevice()) : undefined}
        onAccept={handleAcceptCall}
        onDecline={handleDeclineCall}
      />

      {/* The active call is rendered by GlobalCallOverlay at the app root. */}
    </CallContext.Provider>
  );
};
