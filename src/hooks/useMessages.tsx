import { useEffect, useState } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { playMessageNotification } from '@/utils/notificationSound';
import { parseCallLog } from '@/lib/callLog';
import { MESSAGE_PAGE_SIZE, hasMorePages } from '@/lib/paging';

export interface Message {
  id: string;
  conversation_id: string;
  sender_id: string;
  content: string;
  created_at: string;
  edited_at?: string | null;
  deleted_at?: string | null;
  /** Set while the message is saved in chat, so the chat's timer leaves it alone. */
  saved_at?: string | null;
  sender?: any;
}

export const useMessages = (conversationId: string | null) => {
  const { user } = useAuth();
  const [messages, setMessages] = useState<Message[]>([]);
  const [loading, setLoading] = useState(true);
  const [hasOlder, setHasOlder] = useState(false);
  const [loadingOlder, setLoadingOlder] = useState(false);

  const withSenders = async (rows: any[]): Promise<Message[]> => {
    const senderIds = [...new Set(rows.map(m => m.sender_id))];
    const { data: profiles } = senderIds.length > 0
      ? await supabase.from('profiles').select('id, email, full_name, avatar_url').in('id', senderIds)
      : { data: [] };
    const profilesMap = new Map((profiles || []).map(p => [p.id, p]));
    return rows.map(m => ({ ...m, sender: profilesMap.get(m.sender_id) || null }));
  };

  // Newest page first; older pages are loaded on request.
  const fetchPage = async (before?: string) => {
    let query = supabase
      .from('messages')
      .select('*')
      .eq('conversation_id', conversationId)
      .order('created_at', { ascending: false })
      .limit(MESSAGE_PAGE_SIZE);
    if (before) query = query.lt('created_at', before);
    const { data } = await query;
    const rows = (data || []).reverse();
    return { rows: await withSenders(rows), more: hasMorePages(rows.length) };
  };

  const fetchMessages = async () => {
    if (!conversationId) {
      setMessages([]);
      setHasOlder(false);
      setLoading(false);
      return;
    }
    const { rows, more } = await fetchPage();
    setMessages(rows);
    setHasOlder(more);
    setLoading(false);
  };

  const loadOlder = async () => {
    if (!conversationId || loadingOlder || messages.length === 0) return;
    setLoadingOlder(true);
    const { rows, more } = await fetchPage(messages[0].created_at);
    setMessages(prev => {
      const known = new Set(prev.map(m => m.id));
      return [...rows.filter(m => !known.has(m.id)), ...prev];
    });
    setHasOlder(more);
    setLoadingOlder(false);
  };

  const sendMessage = async (content: string) => {
    if (!conversationId || !user) return;

    const { error } = await supabase
      .from('messages')
      .insert({
        conversation_id: conversationId,
        sender_id: user.id,
        content,
      });

    if (error) {
      console.error('Error sending message:', error);
      const { toast } = await import('@/hooks/use-toast').then(m => ({ toast: m.toast }));
      toast({
        title: 'Message failed',
        description: 'Could not send your message. Please try again.',
        variant: 'destructive',
      });
      return;
    }

    // Send push notification to other members (fire-and-forget)
    try {
      const { data: members } = await supabase
        .from('conversation_members')
        .select('user_id')
        .eq('conversation_id', conversationId)
        .neq('user_id', user.id);

      if (members && members.length > 0) {
        const { data: profile } = await supabase
          .from('profiles')
          .select('full_name, email')
          .eq('id', user.id)
          .maybeSingle();

        const senderName = profile?.full_name || profile?.email || 'Someone';
        const recipientIds = members.map(m => m.user_id);

        supabase.functions.invoke('send-push-notification', {
          body: {
            userIds: recipientIds,
            title: senderName,
            body: content.length > 100 ? content.substring(0, 100) + '…' : content,
            data: { type: 'message', conversationId },
          },
        }).catch(err => console.log('Push notification skipped:', err));
      }
    } catch (e) {
      // Non-critical, don't block
    }
  };

  const editMessage = async (messageId: string, newContent: string) => {
    if (!user) return;
    const { error } = await supabase
      .from('messages')
      .update({ content: newContent, edited_at: new Date().toISOString() })
      .eq('id', messageId)
      .eq('sender_id', user.id);
    if (error) {
      console.error('Error editing message:', error);
      const { toast } = await import('@/hooks/use-toast').then(m => ({ toast: m.toast }));
      toast({ title: 'Edit failed', description: 'Could not edit message.', variant: 'destructive' });
    } else {
      setMessages(prev => prev.map(m => m.id === messageId ? { ...m, content: newContent, edited_at: new Date().toISOString() } : m));
    }
  };

  const deleteMessage = async (messageId: string) => {
    if (!user) return;
    const { error } = await supabase
      .from('messages')
      .update({ deleted_at: new Date().toISOString() })
      .eq('id', messageId)
      .eq('sender_id', user.id);
    if (error) {
      console.error('Error deleting message:', error);
    } else {
      setMessages(prev => prev.map(m => m.id === messageId ? { ...m, deleted_at: new Date().toISOString(), content: '' } : m));
    }
  };

  // Saving keeps a message when the chat clears itself; anyone in the chat can save or unsave.
  const setMessageSaved = async (messageId: string, saved: boolean) => {
    const before = messages.find(m => m.id === messageId)?.saved_at ?? null;
    const patch = (value: string | null) => setMessages(prev => prev.map(m => m.id === messageId ? { ...m, saved_at: value } : m));
    patch(saved ? new Date().toISOString() : null);
    const { error } = await supabase.rpc('set_message_saved', { _message: messageId, _saved: saved });
    if (error) {
      patch(before);
      const { toast } = await import('@/hooks/use-toast').then(m => ({ toast: m.toast }));
      toast({ title: saved ? 'Could not save' : 'Could not unsave', description: 'Please try again.', variant: 'destructive' });
    }
  };

  useEffect(() => {
    fetchMessages();

    if (!conversationId) return;

    const channel = supabase
      .channel(`messages-${conversationId}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'messages',
          filter: `conversation_id=eq.${conversationId}`,
        },
        async (payload) => {
          if (payload.eventType === 'UPDATE') {
            const updated = payload.new as Message;
            setMessages(prev => prev.map(m => m.id === updated.id ? { ...m, content: updated.content, edited_at: updated.edited_at, deleted_at: updated.deleted_at, saved_at: updated.saved_at } : m));
            return;
          }
          if (payload.eventType === 'DELETE') {
            const goneId = (payload.old as { id?: string })?.id;
            if (goneId) setMessages(prev => prev.filter(m => m.id !== goneId));
            return;
          }
          
          const newMessage = payload.new as Message;
          
          if (newMessage.sender_id !== user?.id && !parseCallLog(newMessage.content)) {
            playMessageNotification();
          }
          
          const { data: profile } = await supabase
            .from('profiles')
            .select('id, email, full_name, avatar_url')
            .eq('id', newMessage.sender_id)
            .maybeSingle();
          
          const messageWithSender = { ...newMessage, sender: profile };
          
          setMessages((prev) => {
            if (prev.some(m => m.id === newMessage.id)) return prev;
            return [...prev, messageWithSender];
          });
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [conversationId]);

  return { messages, loading, sendMessage, editMessage, deleteMessage, setMessageSaved, refetch: fetchMessages, hasOlder, loadingOlder, loadOlder };
};
