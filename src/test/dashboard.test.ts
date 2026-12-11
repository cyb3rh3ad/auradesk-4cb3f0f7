import { describe, expect, it } from 'vitest';
import { conversationDetails, homeAgenda, homeConversations } from '@/lib/dashboard';
import type { Conversation } from '@/hooks/useConversations';
import type { Meeting } from '@/hooks/useMeetings';

const meeting = (id: string, scheduled_at: string, status = 'scheduled'): Meeting => ({
  id, scheduled_at, status, title: id, duration_minutes: 60, description: null,
  meeting_link: null, team_id: null, created_by: 'owner', created_at: scheduled_at,
});

describe('home agenda', () => {
  const now = Date.parse('2026-12-10T12:30:00Z');
  it('keeps a meeting happening now before the next upcoming meeting', () => {
    const meetings = [meeting('next', '2026-12-10T14:00:00Z'), meeting('now', '2026-12-10T12:00:00Z')];
    expect(homeAgenda(meetings, now).map(item => item.id)).toEqual(['now', 'next']);
    expect(meetings.map(item => item.id)).toEqual(['next', 'now']);
  });
  it('excludes completed, cancelled and expired meetings', () => {
    expect(homeAgenda([
      meeting('done', '2026-12-10T14:00:00Z', 'completed'),
      meeting('cancelled', '2026-12-10T14:00:00Z', 'cancelled'),
      meeting('expired', '2026-12-10T11:30:00Z'),
      meeting('active', '2026-12-10T12:00:00Z', 'in_progress'),
    ], now).map(item => item.id)).toEqual(['active']);
  });
});

describe('home conversations', () => {
  const chat: Conversation = {
    id: 'chat', name: null, is_group: false, created_at: '', updated_at: '',
    members: [
      { user_id: 'self', profiles: { full_name: 'Me' } },
      { user_id: 'other', profiles: { full_name: 'Alex', avatar_url: 'avatar' } },
    ],
    last_message: { content: 'See you soon', sender_id: 'other', created_at: '' },
  };
  it('shows the other person and the actual last message', () => {
    expect(conversationDetails(chat, 'self')).toEqual({ name: 'Alex', userId: 'other', avatar: 'avatar', preview: 'See you soon' });
  });
  it('shows group names without a misleading individual presence', () => {
    expect(conversationDetails({ ...chat, is_group: true, name: 'Our crew' }, 'self')).toEqual({ name: 'Our crew', userId: undefined, avatar: undefined, preview: 'See you soon' });
  });
  it('hides a private chat once the person is removed as a friend', () => {
    expect(homeConversations([chat], 'self', ['other'], [])).toEqual([chat]);
    expect(homeConversations([chat], 'self', [], [])).toEqual([]);
  });
  it('hides a private chat with a blocked person even while still friends', () => {
    expect(homeConversations([chat], 'self', ['other'], ['other'])).toEqual([]);
  });
  it('keeps group chats whoever is in them', () => {
    const group = { ...chat, is_group: true, name: 'Our crew' };
    expect(homeConversations([group], 'self', [], ['other'])).toEqual([group]);
  });
});
