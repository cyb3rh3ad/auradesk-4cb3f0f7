import { describe, expect, it } from 'vitest';
import {
  aiUseAllowed,
  appReturnUrl,
  PRICE_IDS,
  promoProblem,
  weeklyAiLimit,
  weekStart,
} from '../../supabase/functions/_shared/rules';
import { chatFilePath } from '@/lib/chatFilePath';
import { hasMorePages, MESSAGE_PAGE_SIZE } from '@/lib/paging';
import { callRoomName, teamCallKey } from '@/lib/callSignals';

describe('weekly AI limit', () => {
  it('gives free 15, Advanced 20 and Professional unlimited', () => {
    expect(weeklyAiLimit('free')).toBe(15);
    expect(weeklyAiLimit('advanced')).toBe(20);
    expect(weeklyAiLimit('professional')).toBeNull();
  });

  it('treats an unknown or missing plan as free', () => {
    expect(weeklyAiLimit(undefined)).toBe(15);
    expect(weeklyAiLimit('enterprise')).toBe(15);
  });

  it('stops a free account at its 15th use and never stops Professional', () => {
    expect(aiUseAllowed('free', 14)).toBe(true);
    expect(aiUseAllowed('free', 15)).toBe(false);
    expect(aiUseAllowed('advanced', 19)).toBe(true);
    expect(aiUseAllowed('advanced', 20)).toBe(false);
    expect(aiUseAllowed('professional', 100000)).toBe(true);
  });

  it('counts weeks from Monday', () => {
    expect(weekStart(new Date('2026-12-10T20:00:00Z'))).toBe('2026-12-07'); // Thursday
    expect(weekStart(new Date('2026-12-07T00:00:00Z'))).toBe('2026-12-07'); // Monday
    expect(weekStart(new Date('2026-12-13T23:59:00Z'))).toBe('2026-12-07'); // Sunday
  });
});

describe('promo codes', () => {
  const now = new Date('2026-12-10T12:00:00Z');
  const good = { active: true, expires_at: null, max_uses: 20, current_uses: 1 };

  it('accepts an active code with uses left', () => {
    expect(promoProblem(good, false, now)).toBeNull();
  });

  it('rejects a missing or switched-off code', () => {
    expect(promoProblem(null, false, now)).toBe('Invalid promo code');
    expect(promoProblem({ ...good, active: false }, false, now)).toBe('Invalid promo code');
  });

  it('rejects an expired code', () => {
    expect(promoProblem({ ...good, expires_at: '2026-12-01T00:00:00Z' }, false, now)).toBe('Promo code has expired');
  });

  it('rejects a code that reached its maximum uses', () => {
    expect(promoProblem({ ...good, current_uses: 20 }, false, now)).toBe('Promo code has reached maximum uses');
  });

  it('lets each person use a code only once', () => {
    expect(promoProblem(good, true, now)).toBe('You have already used this promo code');
  });
});

describe('checkout', () => {
  it('returns people to the plan page inside the app after paying', () => {
    expect(appReturnUrl('https://auradesk.lovable.app', '/subscription?success=true')).toBe(
      'https://auradesk.lovable.app/#/subscription?success=true',
    );
  });

  it('falls back to the published site when the app has no web address', () => {
    expect(appReturnUrl('file://', '/subscription')).toBe('https://auradesk.lovable.app/#/subscription');
    expect(appReturnUrl(null, '/subscription')).toBe('https://auradesk.lovable.app/#/subscription');
  });

  it('only accepts the two paid plans', () => {
    expect(Object.values(PRICE_IDS).sort()).toEqual(['advanced', 'professional']);
    expect(PRICE_IDS['price_made_up']).toBeUndefined();
  });
});

describe('chat files', () => {
  it('finds the stored path in an old public link', () => {
    expect(
      chatFilePath('https://x.supabase.co/storage/v1/object/public/chat-files/conv-1/user-1/170-photo%20one.jpg'),
    ).toBe('conv-1/user-1/170-photo one.jpg');
  });

  it('leaves other links alone', () => {
    expect(chatFilePath('https://example.com/cat.png')).toBeNull();
    expect(chatFilePath('https://x.supabase.co/storage/v1/object/public/avatars/u/1.png')).toBeNull();
  });
});

describe('message history', () => {
  it('offers older messages only after a full page', () => {
    expect(hasMorePages(MESSAGE_PAGE_SIZE)).toBe(true);
    expect(hasMorePages(MESSAGE_PAGE_SIZE - 1)).toBe(false);
  });
});

describe('team calls', () => {
  it('ring in the team room, other calls in the conversation room', () => {
    expect(callRoomName({ conversationId: teamCallKey('t1'), roomName: 'team-call-t1' })).toBe('team-call-t1');
    expect(callRoomName({ conversationId: 'c1' })).toBe('call-c1');
  });
});
