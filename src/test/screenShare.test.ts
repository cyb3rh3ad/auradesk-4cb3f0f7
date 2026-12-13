import { describe, expect, it } from 'vitest';
import { canShareScreen, helpAnswerNote, helpShowMode, isHandheld } from '@/lib/screenShare';

const desktop = { hasDisplayCapture: true, userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/130', maxTouchPoints: 0 };
const android = { hasDisplayCapture: true, userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) Chrome/130 Mobile Safari/537.36', maxTouchPoints: 5 };
const iphone = { hasDisplayCapture: false, userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) Safari/604.1', maxTouchPoints: 5 };
const ipad = { hasDisplayCapture: true, userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Version/17.0 Safari/605.1.15', maxTouchPoints: 5 };
const mac = { ...ipad, maxTouchPoints: 0 };

describe('showing the problem in a help session', () => {
  it('computers share their screen', () => {
    expect(helpShowMode(desktop)).toBe('screen');
    expect(helpShowMode(mac)).toBe('screen');
    expect(canShareScreen(desktop)).toBe(true);
  });

  it('phones and tablets show their camera instead, even when the browser claims screen capture', () => {
    expect(helpShowMode(android)).toBe('camera');
    expect(helpShowMode(iphone)).toBe('camera');
    expect(helpShowMode(ipad)).toBe('camera');
    expect(isHandheld(ipad)).toBe(true);
    expect(canShareScreen(android)).toBe(false);
  });

  it('a computer whose browser has no screen capture falls back to the camera', () => {
    expect(helpShowMode({ ...desktop, hasDisplayCapture: false })).toBe('camera');
  });

  it('the answer line says what will be shown', () => {
    expect(helpAnswerNote(desktop)).toContain('share your screen');
    expect(helpAnswerNote(android)).toContain('camera');
  });
});
