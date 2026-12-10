import type { Conversation } from '@/hooks/useConversations';
import type { Meeting } from '@/hooks/useMeetings';

export function conversationDetails(conversation: Conversation, userId?: string) {
  const other = conversation.members?.find(member => member.user_id !== userId);
  return {
    name: conversation.is_group ? conversation.name || 'Unnamed group' : other?.profiles?.full_name || other?.profiles?.email || 'Private chat',
    avatar: conversation.is_group ? undefined : other?.profiles?.avatar_url || undefined,
    userId: conversation.is_group ? undefined : other?.user_id,
    preview: conversation.last_message?.content || 'No messages yet',
  };
}

export function homeAgenda(meetings: Meeting[], now: number) {
  return meetings.filter(meeting => {
    const start = Date.parse(meeting.scheduled_at);
    const end = start + meeting.duration_minutes * 60_000;
    return (meeting.status === 'scheduled' || meeting.status === 'in_progress') && end > now;
  }).sort((a, b) => Date.parse(a.scheduled_at) - Date.parse(b.scheduled_at));
}
