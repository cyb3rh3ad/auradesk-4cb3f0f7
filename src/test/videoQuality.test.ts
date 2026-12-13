import { describe, it, expect } from 'vitest';
import { autoSendLevel, loadVideoQuality, saveVideoQuality, videoSettings } from '@/lib/videoQuality';

describe('video quality in calls', () => {
  it('sends a sharper picture the higher the choice', () => {
    expect(videoSettings('hd').height).toBe(1080);
    expect(videoSettings('standard').height).toBe(720);
    expect(videoSettings('saver').height).toBe(360);
    expect(videoSettings('hd').maxBitrate).toBeGreaterThan(videoSettings('standard').maxBitrate);
    expect(videoSettings('standard').maxBitrate).toBeGreaterThan(videoSettings('saver').maxBitrate);
  });

  it('auto starts from the standard picture', () => {
    expect(videoSettings('auto')).toEqual(videoSettings('standard'));
  });

  it('auto steps down as the connection gets worse and back up when it recovers', () => {
    expect(autoSendLevel('excellent')).toBe('high');
    expect(autoSendLevel('good')).toBe('high');
    expect(autoSendLevel('poor')).toBe('medium');
    expect(autoSendLevel('lost')).toBe('low');
    expect(autoSendLevel(undefined)).toBe('high');
  });

  it('remembers the choice and falls back to auto', () => {
    const store = new Map<string, string>();
    const storage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v) };
    expect(loadVideoQuality(storage)).toBe('auto');
    saveVideoQuality('hd', storage);
    expect(loadVideoQuality(storage)).toBe('hd');
    store.set([...store.keys()][0], 'ultra');
    expect(loadVideoQuality(storage)).toBe('auto');
  });
});
