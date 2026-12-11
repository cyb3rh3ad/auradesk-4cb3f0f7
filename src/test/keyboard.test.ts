import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { keyboardInset, keyboardLayout, nextBaseline, visibleHeightAboveKeyboard } from '@/lib/keyboard';

describe('on-screen keyboard', () => {
  const phone = { width: 390, height: 844 };

  it('sees the keyboard when the whole window shrinks with it', () => {
    expect(keyboardInset(phone, 500, true)).toBe(344);
    expect(keyboardLayout(phone, 500, true)).toEqual({ open: true, compact: false });
  });

  it('ignores the address bar, system bar and hardware-keyboard strip', () => {
    expect(keyboardInset(phone, 780, true)).toBe(0);
    expect(keyboardInset({ width: 820, height: 1180 }, 1125, true)).toBe(0);
  });

  it('is closed when nothing is being typed into', () => {
    expect(keyboardLayout(phone, 500, false)).toEqual({ open: false, compact: false });
  });

  it('sees the keyboard on a phone held sideways and asks for the compact layout', () => {
    expect(keyboardLayout({ width: 844, height: 390 }, 190, true)).toEqual({ open: true, compact: true });
  });

  it('sees the keyboard on a tablet without the compact layout', () => {
    expect(keyboardLayout({ width: 820, height: 1180 }, 800, true)).toEqual({ open: true, compact: false });
  });

  it('keeps the tallest height for one orientation and starts over after rotating', () => {
    expect(nextBaseline(phone, { width: 390, height: 500 })).toEqual(phone);
    expect(nextBaseline({ width: 390, height: 780 }, phone)).toEqual(phone);
    expect(nextBaseline(phone, { width: 844, height: 390 })).toEqual({ width: 844, height: 390 });
  });

  it('uses the height the phone app reports when the window did not shrink for the keyboard', () => {
    const visible = visibleHeightAboveKeyboard(phone, 844, 320);
    expect(visible).toBe(524);
    expect(keyboardLayout(phone, visible, true).open).toBe(true);
  });

  it('does not take the keyboard off twice when the window already shrank', () => {
    expect(visibleHeightAboveKeyboard(phone, 524, 320)).toBe(524);
    expect(visibleHeightAboveKeyboard(phone, 844, 0)).toBe(844);
  });
});

describe('home-screen app', () => {
  it('is not installed in full-screen mode, where Android cannot push the app above the keyboard', () => {
    const manifest = JSON.parse(readFileSync('public/manifest.json', 'utf8'));
    expect(manifest.display).toBe('standalone');
    expect(manifest.display_override).not.toContain('fullscreen');
  });
});
