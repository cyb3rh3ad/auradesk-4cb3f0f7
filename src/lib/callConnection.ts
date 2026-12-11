import { Room } from 'livekit-client';
import { supabase } from '@/integrations/supabase/client';
import { createCallTokenCache, type CallTokenResult } from '@/lib/callToken';

const fetchCallToken = async (roomName: string, participantName: string): Promise<CallTokenResult> => {
  const { data, error } = await supabase.functions.invoke('livekit-token', { body: { roomName, participantName } });
  if (error) return { status: (error as any)?.context?.status, error: error.message || 'Failed to get call token' };
  return { token: data?.token, url: data?.url, error: data?.error };
};

const cache = createCallTokenCache(async (roomName, participantName) => {
  const result = await fetchCallToken(roomName, participantName);
  // Open the route to the call server too, so joining skips that step.
  if (result.token && result.url) new Room().prepareConnection(result.url, result.token).catch(() => {});
  return result;
});

/** Call when a call is likely to start in a moment (ringing, pointing at the call button). */
export const prefetchCallToken = cache.prefetch;
export const takeCallToken = cache.take;

/** The name others see on this person's tile. */
export const callParticipantName = (email?: string | null) => email?.split('@')[0] || 'User';
