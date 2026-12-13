import { describe, it, expect } from 'vitest';
import { CLEAR_CHOICES, clearNotice, isExpired, nextExpiryIn } from '@/lib/chatClearance';
import { chatFileIn, partsFolderOf } from '../../supabase/functions/_shared/chatCleanup';

const HOUR = 3_600_000;
const now = Date.parse('2026-12-13T12:00:00Z');
const sent = (hoursAgo: number, saved = false) => ({
  created_at: new Date(now - hoursAgo * HOUR).toISOString(),
  saved_at: saved ? new Date(now).toISOString() : null,
});

describe('when a chat clears itself', () => {
  it('offers never, 24 hours, 3 days and a week', () => {
    expect(CLEAR_CHOICES.map((c) => c.hours)).toEqual([null, 24, 72, 168]);
  });

  it('never clears anything when set to never', () => {
    expect(isExpired(sent(10_000), null, now)).toBe(false);
    expect(clearNotice(null)).toBeNull();
  });

  it('clears an unsaved message once the chosen time has passed since it was sent', () => {
    expect(isExpired(sent(23), 24, now)).toBe(false);
    expect(isExpired(sent(25), 24, now)).toBe(true);
    expect(isExpired(sent(71), 72, now)).toBe(false);
    expect(isExpired(sent(73), 72, now)).toBe(true);
    expect(isExpired(sent(167), 168, now)).toBe(false);
    expect(isExpired(sent(169), 168, now)).toBe(true);
  });

  it('covers old messages too, and keeps whatever was saved in chat', () => {
    expect(isExpired(sent(5_000), 24, now)).toBe(true);
    expect(isExpired(sent(5_000, true), 24, now)).toBe(false);
  });

  it('knows when the next message runs out', () => {
    expect(nextExpiryIn([sent(30), sent(23), sent(1), sent(23.5, true)], 24, now)).toBe(HOUR);
    expect(nextExpiryIn([sent(30)], 24, now)).toBeNull();
    expect(nextExpiryIn([sent(1)], null, now)).toBeNull();
  });
});

describe('files removed with a cleared message', () => {
  const chat = '11111111-1111-1111-1111-111111111111';
  const me = '22222222-2222-2222-2222-222222222222';
  const base = 'https://x.supabase.co/storage/v1/object/public/chat-files/';

  it('finds the file of a file or voice message', () => {
    expect(chatFileIn(`[file:a b.png](${base}${chat}/${me}/1-a_b.png)`, chat, me)).toBe(`${chat}/${me}/1-a_b.png`);
    expect(chatFileIn(`[voice:1200](${base}${chat}/${me}/voice_1.webm)`, chat, me)).toBe(`${chat}/${me}/voice_1.webm`);
    expect(chatFileIn('hello', chat, me)).toBeNull();
  });

  it('never touches a file from another chat or another sender', () => {
    const other = '33333333-3333-3333-3333-333333333333';
    expect(chatFileIn(`[file:x](${base}${other}/${me}/x)`, chat, me)).toBeNull();
    expect(chatFileIn(`[file:x](${base}${chat}/${other}/x)`, chat, me)).toBeNull();
    expect(chatFileIn(`[file:x](${base}${chat}/${me}/../../${other}/x)`, chat, me)).toBeNull();
    expect(chatFileIn(`[file:x](${base}${chat}/${me}/%2E%2E/x)`, chat, me)).toBeNull();
  });

  it('removes a file stored in parts as its whole folder', () => {
    expect(partsFolderOf(`${chat}/${me}/big.zip.5.auraparts/manifest.json`)).toBe(`${chat}/${me}/big.zip.5.auraparts`);
    expect(partsFolderOf(`${chat}/${me}/photo.png`)).toBeNull();
  });
});
