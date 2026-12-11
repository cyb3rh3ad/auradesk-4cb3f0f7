import { describe, it, expect } from 'vitest';
import { callPerson, callInitials, profileIdsToLoad } from '@/lib/callPeople';

const id = '11111111-2222-3333-4444-555555555555';

describe('call tiles', () => {
  it('shows the profile picture and profile name instead of the name the call was joined with', () => {
    const person = callPerson({ id, full_name: 'Blaž Germič', username: 'blaz', avatar_url: 'https://x/a.png' }, 'blaz.topg');
    expect(person).toEqual({ name: 'Blaž Germič', avatarUrl: 'https://x/a.png' });
  });

  it('falls back to the username, then the joined name, and to no picture', () => {
    expect(callPerson({ id, full_name: ' ', username: 'blaz', avatar_url: null }, 'x')).toEqual({ name: 'blaz', avatarUrl: null });
    expect(callPerson(undefined, 'blaz.topg')).toEqual({ name: 'blaz.topg', avatarUrl: null });
    expect(callPerson(undefined, undefined).name).toBe('User');
  });

  it('uses the same two-letter initials as the chat', () => {
    expect(callInitials('Blaž Germič')).toBe('BG');
    expect(callInitials('blaz.topg')).toBe('B');
  });

  it('looks up each account once and skips non-account identities', () => {
    expect(profileIdsToLoad([id, id, 'guest-1'], {})).toEqual([id]);
    expect(profileIdsToLoad([id], { [id]: true })).toEqual([]);
  });
});
