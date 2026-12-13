import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import type { ClearAfter } from '@/lib/chatClearance';

const key = (conversationId: string | null) => ['chat-clearance', conversationId];

/** The chat's disappearing-messages timer (hours, or null for never) and a way to change it. */
export function useChatClearance(conversationId: string | null) {
  const client = useQueryClient();
  const { data } = useQuery({
    queryKey: key(conversationId),
    enabled: !!conversationId,
    // The other person can change it too; there is no live feed for chat settings.
    refetchInterval: 60_000,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('conversations')
        .select('clear_after_hours')
        .eq('id', conversationId!)
        .maybeSingle();
      if (error) throw error;
      return (data?.clear_after_hours ?? null) as ClearAfter | null;
    },
  });

  const setHours = async (hours: ClearAfter | null) => {
    if (!conversationId) return;
    const before = client.getQueryData(key(conversationId));
    client.setQueryData(key(conversationId), hours);
    const { error } = await supabase.rpc('set_chat_clearance', { _conversation: conversationId, _hours: hours as number });
    if (error) {
      client.setQueryData(key(conversationId), before);
      toast.error('Could not change when this chat clears');
    }
  };

  return { hours: data ?? null, setHours };
}
