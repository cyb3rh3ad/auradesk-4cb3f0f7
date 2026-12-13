import { describe, it, expect } from 'vitest';
import { storageBase, retryDelayMs, chunkEnd, CHUNK_BYTES, transferNote, transferPercent, timeLeftText, speedMeter, runPool, uploadErrorText } from '@/lib/upload';

const MB = 1024 * 1024;

describe('uploads', () => {
  it('sends files to the storage host of the same backend', () => {
    expect(storageBase('https://abc123.supabase.co')).toBe('https://abc123.storage.supabase.co');
    expect(storageBase('https://abc123.supabase.co/')).toBe('https://abc123.storage.supabase.co');
    expect(storageBase('http://localhost:54321')).toBe('http://localhost:54321');
  });

  it('waits longer between tries, up to 20 seconds', () => {
    expect([0, 1, 2, 3, 10].map(retryDelayMs)).toEqual([1000, 2000, 4000, 8000, 20000]);
  });

  it('cuts a resumed file into 6 MB pieces with a shorter last one', () => {
    expect(CHUNK_BYTES).toBe(6 * MB);
    expect(chunkEnd(0, 20 * MB)).toBe(6 * MB);
    expect(chunkEnd(18 * MB, 20 * MB)).toBe(20 * MB);
  });

  it('describes progress with speed and time left', () => {
    expect(transferNote(300 * MB, 1200 * MB, 30 * MB)).toBe('300 MB of 1.2 GB · 30.0 MB/s · 30 s left');
    expect(transferNote(0, 10 * MB, 0)).toBe('0 B of 10.0 MB');
    expect(transferPercent(999, 1000)).toBe(99);
    expect(transferPercent(1000, 1000)).toBe(100);
    expect(timeLeftText(90)).toBe('2 min left');
    expect(timeLeftText(3600 + 20 * 60)).toBe('1 h 20 min left');
  });

  it('measures speed over recent readings', () => {
    const speed = speedMeter(4000);
    expect(speed(0, 0)).toBe(0);
    expect(speed(10 * MB, 1000)).toBe(10 * MB);
    speed(20 * MB, 2000);
    speed(20 * MB, 6000);
    expect(speed(20 * MB, 7000)).toBe(0);
  });

  it('runs a few at a time and keeps results in the picked order', async () => {
    let running = 0;
    let most = 0;
    const out = await runPool([30, 5, 20, 1, 10], 3, async (ms, i) => {
      most = Math.max(most, ++running);
      await new Promise((r) => setTimeout(r, ms));
      running--;
      return i;
    });
    expect(out).toEqual([0, 1, 2, 3, 4]);
    expect(most).toBe(3);
  });

  it('explains a refused upload in plain words', () => {
    expect(uploadErrorText(413, '')).toBe('This file is too large.');
    expect(uploadErrorText(400, '{"message":"The object exceeded the maximum allowed size"}')).toBe('This file is too large.');
    expect(uploadErrorText(500, 'oops')).toMatch(/upload failed/i);
  });
});
