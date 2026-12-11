import type { Conversation } from '@/hooks/useConversations';
import type { Meeting } from '@/hooks/useMeetings';
import { parseCallLog, callLogText } from '@/lib/callLog';

export function conversationDetails(conversation: Conversation, userId?: string) {
  const other = conversation.members?.find(member => member.user_id !== userId);
  const last = conversation.last_message;
  const call = parseCallLog(last?.content);
  return {
    name: conversation.is_group ? conversation.name || 'Unnamed group' : other?.profiles?.full_name || other?.profiles?.email || 'Private chat',
    avatar: conversation.is_group ? undefined : other?.profiles?.avatar_url || undefined,
    userId: conversation.is_group ? undefined : other?.user_id,
    preview: call ? callLogText(call, last?.sender_id === userId) : last?.content || 'No messages yet',
  };
}

/** Home shows group chats, and private chats only with current friends who are not blocked. */
export function homeConversations(conversations: Conversation[], userId: string | undefined, friendIds: string[], blockedIds: string[]) {
  return conversations.filter(conversation => {
    if (conversation.is_group) return true;
    const other = conversation.members?.find(member => member.user_id !== userId)?.user_id;
    return !!other && friendIds.includes(other) && !blockedIds.includes(other);
  });
}

export function homeAgenda(meetings: Meeting[], now: number) {
  return meetings.filter(meeting => {
    const start = Date.parse(meeting.scheduled_at);
    const end = start + meeting.duration_minutes * 60_000;
    return (meeting.status === 'scheduled' || meeting.status === 'in_progress') && end > now;
  }).sort((a, b) => Date.parse(a.scheduled_at) - Date.parse(b.scheduled_at));
}
