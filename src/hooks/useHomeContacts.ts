import { useEffect, useState } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/contexts/AuthContext';

/** Accepted friends and blocks (either direction) of the signed-in person, kept live. */
export const useHomeContacts = () => {
  const { user } = useAuth();
  const userId = user?.id;
  const [friendIds, setFriendIds] = useState<string[]>([]);
  const [blockedIds, setBlockedIds] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!userId) return;
    let active = true;

    const load = async () => {
      const [friends, blocks] = await Promise.all([
        supabase.from('friendships').select('user_id, friend_id').eq('status', 'accepted')
          .or(`user_id.eq.${userId},friend_id.eq.${userId}`),
        supabase.from('blocked_users').select('user_id, blocked_user_id')
          .or(`user_id.eq.${userId},blocked_user_id.eq.${userId}`),
      ]);
      if (!active) return;
      // Keep the last known lists when a request fails, so chats don't vanish on a network blip.
      if (!friends.error) setFriendIds((friends.data || []).map(row => row.user_id === userId ? row.friend_id : row.user_id));
      if (!blocks.error) setBlockedIds((blocks.data || []).map(row => row.user_id === userId ? row.blocked_user_id : row.user_id));
      setLoading(false);
    };

    load();
    const channel = supabase
      .channel(`home-contacts-${userId}-${Math.random().toString(36).slice(2)}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'friendships' }, load)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'blocked_users' }, load)
      .subscribe();

    return () => {
      active = false;
      supabase.removeChannel(channel);
    };
  }, [userId]);

  return { friendIds, blockedIds, loading };
};
