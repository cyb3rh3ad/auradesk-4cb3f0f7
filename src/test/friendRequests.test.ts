import { describe, expect, it } from 'vitest';
import { addFriendState, friendRequestName, newIncomingRequests, splitFriendRequests, type FriendRequest } from '@/lib/friendRequests';

const request = (id: string, direction: FriendRequest['direction']): FriendRequest => ({
  id, direction, other_id: `user-${id}`, username: `name${id}`, full_name: null, avatar_url: null, created_at: '2026-12-11T10:00:00Z',
});

describe('friend requests', () => {
  it('separates received requests from sent ones', () => {
    const { incoming, outgoing } = splitFriendRequests([request('a', 'incoming'), request('b', 'outgoing'), request('c', 'incoming')]);
    expect(incoming.map(r => r.id)).toEqual(['a', 'c']);
    expect(outgoing.map(r => r.id)).toEqual(['b']);
  });

  it('announces only received requests that were not seen before', () => {
    const list = [request('a', 'incoming'), request('b', 'outgoing'), request('c', 'incoming')];
    expect(newIncomingRequests(['a'], list).map(r => r.id)).toEqual(['c']);
    expect(newIncomingRequests(['a', 'c'], list)).toEqual([]);
  });

  it('shows the full name, then the username', () => {
    expect(friendRequestName({ full_name: 'Ana Novak', username: 'ana' })).toBe('Ana Novak');
    expect(friendRequestName({ full_name: ' ', username: 'ana' })).toBe('@ana');
    expect(friendRequestName({ full_name: null, username: null })).toBe('Someone');
  });
});

describe('adding a friend', () => {
  it('sends a request when nothing links the two people', () => {
    expect(addFriendState([{ user_id: 'me', friend_id: 'x', status: 'accepted' }], 'me', 'other')).toBe('send');
  });
  it('does not send a second request in either direction', () => {
    expect(addFriendState([{ user_id: 'me', friend_id: 'other', status: 'pending' }], 'me', 'other')).toBe('you-asked-them');
    expect(addFriendState([{ user_id: 'other', friend_id: 'me', status: 'pending' }], 'me', 'other')).toBe('they-asked-you');
  });
  it('recognises existing friends whoever asked first', () => {
    expect(addFriendState([{ user_id: 'other', friend_id: 'me', status: 'accepted' }], 'me', 'other')).toBe('already-friends');
  });
});
