import { describe, it, expect } from 'vitest';
import { encodeCallLog, parseCallLog, callOutcome, callSeconds, callLogText, isMissedCall, formatCallDuration } from '@/lib/callLog';

describe('call entries in chat', () => {
  it('survives being stored as a message and read back', () => {
    const log = { isVideo: true, outcome: 'completed' as const, seconds: 222 };
    expect(parseCallLog(encodeCallLog(log))).toEqual(log);
    expect(parseCallLog('hello')).toBeNull();
    expect(parseCallLog('look: [call:voice:missed:0] ok')).toBeNull();
  });

  it('records an unanswered call as missed, a refused one as declined, an answered one as completed', () => {
    expect(callOutcome({ answered: false })).toBe('missed');
    expect(callOutcome({ answered: false, declined: true })).toBe('declined');
    expect(callOutcome({ answered: true, declined: true })).toBe('completed');
  });

  it('measures length from answer to hang-up only', () => {
    expect(callSeconds(null, 50_000)).toBe(0);
    expect(callSeconds(10_000, 232_000)).toBe(222);
    expect(formatCallDuration(222)).toBe('3:42');
    expect(formatCallDuration(3725)).toBe('1:02:05');
  });

  it('shows a missed call only to the person who was called', () => {
    const missed = { isVideo: false, outcome: 'missed' as const, seconds: 0 };
    expect(isMissedCall(missed, false)).toBe(true);
    expect(isMissedCall(missed, true)).toBe(false);
    expect(callLogText(missed, false)).toBe('Missed voice call');
    expect(callLogText(missed, true)).toBe('Voice call · No answer');
    expect(callLogText({ isVideo: true, outcome: 'completed', seconds: 65 }, false)).toBe('Video call · 1:05');
  });
});
