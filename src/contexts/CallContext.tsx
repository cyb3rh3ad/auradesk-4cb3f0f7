import React, { createContext, useContext, useState, useEffect, useCallback, useRef } from 'react';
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
  callUserTopic,
  shouldEndForEveryone,
} from '@/lib/callSignals';

interface CallInvitation {
  callerId: string;
  callerName: string;
  callerAvatar: string | null;
  conversationId: string;
  conversationName: string;
  isVideo: boolean;
  isGroup: boolean;
  memberIds: string[];
  receivedAt: number;
}

interface ActiveCall {
  conversationId: string;
  conversationName: string;
  isVideo: boolean;
  isCaller: boolean;
  isGroup: boolean;
  peerIds: string[];
}

interface CallContextType {
  startCall: (conversationId: string, conversationName: string, isVideo: boolean) => Promise<void>;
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
  const ringIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const ownChannelRef = useRef<Channel | null>(null);
  const sendChannelsRef = useRef<Map<string, Channel>>(new Map());

  const setActiveCall = useCallback((call: ActiveCall | null) => {
    activeCallRef.current = call;
    setActiveCallState(call);
  }, []);

  const setIncomingCall = useCallback((call: CallInvitation | null) => {
    incomingRef.current = call;
    setIncomingCallState(call);
  }, []);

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
        setIncomingCall({
          callerId: signal.fromUserId,
          callerName: signal.callerName || 'Someone',
          callerAvatar: signal.callerAvatar ?? null,
          conversationId: signal.conversationId,
          conversationName: signal.conversationName || 'Call',
          isVideo: !!signal.isVideo,
          isGroup: !!signal.isGroup,
          memberIds: signal.memberIds || [],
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

  const startCall = useCallback(
    async (conversationId: string, conversationName: string, isVideo: boolean) => {
      if (!user || activeCallRef.current) return;

      // Open the call window right away; the details below arrive a moment later.
      answeredRef.current = false;
      setIncomingCall(null);
      setActiveCall({ conversationId, conversationName, isVideo, isCaller: true, isGroup: false, peerIds: [] });

      const [membersRes, profileRes, convRes] = await Promise.all([
        supabase.from('conversation_members').select('user_id').eq('conversation_id', conversationId),
        supabase.from('profiles').select('full_name, avatar_url, email').eq('id', user.id).maybeSingle(),
        supabase.from('conversations').select('is_group').eq('id', conversationId).maybeSingle(),
      ]);

      // Hung up while we were loading.
      if (activeCallRef.current?.conversationId !== conversationId) return;

      const memberIds = (membersRes.data || []).map((m) => m.user_id);
      const peerIds = memberIds.filter((id) => id !== user.id);
      const isGroup = convRes.data?.is_group ?? peerIds.length > 1;
      const callerName = profileRes.data?.full_name || profileRes.data?.email || 'Unknown';

      setActiveCall({ conversationId, conversationName, isVideo, isCaller: true, isGroup, peerIds });

      const invitation = {
        type: 'invitation' as const,
        conversationId,
        callerName,
        callerAvatar: profileRes.data?.avatar_url ?? null,
        conversationName,
        isVideo,
        isGroup,
        memberIds,
      };

      sendSignal(peerIds, invitation);
      sendCallPushNotification(peerIds, conversationId, user.id, callerName, conversationName, isVideo);

      // Keep ringing until someone answers.
      let rings = 0;
      stopRinging();
      ringIntervalRef.current = setInterval(() => {
        const current = activeCallRef.current;
        if (!current || current.conversationId !== conversationId || answeredRef.current) {
          stopRinging();
          return;
        }
        rings++;
        if (rings >= MAX_RINGS) {
          stopRinging();
          sendSignal(peerIds, { type: 'cancelled', conversationId });
          if (!isGroup) {
            setActiveCall(null);
            toast({ title: 'No answer', description: `${conversationName} didn't pick up.` });
          }
          return;
        }
        sendSignal(peerIds, invitation);
      }, RING_INTERVAL_MS);
    },
    [user, sendSignal, sendCallPushNotification, stopRinging, setActiveCall, setIncomingCall, toast],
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
    }
    answeredRef.current = false;
    setActiveCall(null);
    setIncomingCall(null);
  }, [sendSignal, stopRinging, setActiveCall, setIncomingCall]);

  const handleAcceptCall = useCallback(() => {
    const call = incomingRef.current;
    if (!call || !user) return;

    answeredRef.current = true;
    sendSignal([call.callerId, user.id], { type: 'accepted', conversationId: call.conversationId });

    setActiveCall({
      conversationId: call.conversationId,
      // In a one-to-one call, the caller's name is the title on the receiving side.
      conversationName: call.isGroup ? call.conversationName : call.callerName,
      isVideo: call.isVideo,
      isCaller: false,
      isGroup: call.isGroup,
      peerIds: call.isGroup ? call.memberIds.filter((id) => id !== user.id) : [call.callerId],
    });
    setIncomingCall(null);
  }, [user, sendSignal, setActiveCall, setIncomingCall]);

  const handleDeclineCall = useCallback(() => {
    const call = incomingRef.current;
    if (call && user) {
      sendSignal([call.callerId, user.id], { type: 'declined', conversationId: call.conversationId });
    }
    setIncomingCall(null);
  }, [user, sendSignal, setIncomingCall]);

  return (
    <CallContext.Provider value={{ startCall, endCurrentCall, activeCall }}>
      {children}

      <IncomingCallDialog
        open={!!incomingCall && !activeCall}
        callerName={incomingCall?.callerName || ''}
        callerAvatar={incomingCall?.callerAvatar}
        isVideo={incomingCall?.isVideo || false}
        onAccept={handleAcceptCall}
        onDecline={handleDeclineCall}
      />

      {/* The active call is rendered by GlobalCallOverlay at the app root. */}
    </CallContext.Provider>
  );
};
