import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/contexts/AuthContext';

export interface HelpContact {
  id: string;
  name: string;
  username: string | null;
  avatarUrl: string | null;
}

/** People the signed-in person can ask for help directly: friends and teammates, not blocked either way. */
export const useHelpContacts = (enabled: boolean) => {
  const { user } = useAuth();
  const userId = user?.id;

  return useQuery({
    queryKey: ['help-contacts', userId],
    enabled: enabled && !!userId,
    staleTime: 60_000,
    queryFn: async (): Promise<HelpContact[]> => {
      const [friends, myTeams, blocks] = await Promise.all([
        supabase.from('friendships').select('user_id, friend_id').eq('status', 'accepted')
          .or(`user_id.eq.${userId},friend_id.eq.${userId}`),
        supabase.from('team_members').select('team_id').eq('user_id', userId!),
        supabase.from('blocked_users').select('user_id, blocked_user_id')
          .or(`user_id.eq.${userId},blocked_user_id.eq.${userId}`),
      ]);
      if (friends.error) throw friends.error;
      if (myTeams.error) throw myTeams.error;

      const teamIds = (myTeams.data || []).map((t) => t.team_id);
      const mates = teamIds.length
        ? await supabase.from('team_members').select('user_id').in('team_id', teamIds)
        : { data: [], error: null };
      if (mates.error) throw mates.error;

      const blocked = new Set((blocks.data || []).map((b) => (b.user_id === userId ? b.blocked_user_id : b.user_id)));
      const ids = new Set<string>();
      (friends.data || []).forEach((f) => ids.add(f.user_id === userId ? f.friend_id : f.user_id));
      (mates.data || []).forEach((m) => ids.add(m.user_id));
      ids.delete(userId!);
      blocked.forEach((id) => ids.delete(id));
      if (ids.size === 0) return [];

      const { data, error } = await supabase
        .from('profiles')
        .select('id, full_name, username, email, avatar_url')
        .in('id', [...ids]);
      if (error) throw error;

      return (data || [])
        .map((p) => ({ id: p.id, name: p.full_name || p.username || p.email?.split('@')[0] || 'Unknown', username: p.username, avatarUrl: p.avatar_url }))
        .sort((a, b) => a.name.localeCompare(b.name));
    },
  });
};
