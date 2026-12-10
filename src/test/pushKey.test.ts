import { describe, expect, it } from 'vitest';
import { madeWithPushKey, pushKeyBytes } from '@/lib/pushKey';

const toB64Url = (bytes: number[]) =>
  btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=/g, '');

describe('push key rotation', () => {
  const current = toB64Url([4, 250, 251, 252, 9, 8, 7]);

  it('keeps a browser sign-up made with the current key', () => {
    expect(madeWithPushKey(pushKeyBytes(current).buffer as ArrayBuffer, current)).toBe(true);
  });

  it('rejects a sign-up made with a replaced key', () => {
    const old = new Uint8Array([4, 250, 251, 252, 9, 8, 6]).buffer;
    expect(madeWithPushKey(old, current)).toBe(false);
  });

  it('rejects a sign-up with no key or a key of another length', () => {
    expect(madeWithPushKey(null, current)).toBe(false);
    expect(madeWithPushKey(new Uint8Array([4, 250]).buffer, current)).toBe(false);
  });
});
