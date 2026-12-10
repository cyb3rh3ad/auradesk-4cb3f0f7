/** Decodes the URL-safe base64 public push key into the bytes the browser expects. */
export function pushKeyBytes(base64Url: string): Uint8Array {
  const padding = '='.repeat((4 - (base64Url.length % 4)) % 4);
  const raw = atob((base64Url + padding).replace(/-/g, '+').replace(/_/g, '/'));
  const out = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

/**
 * True when a browser's existing push sign-up was made with the current key.
 * A sign-up made with another key (or one that hides its key) can no longer be reached.
 */
export function madeWithPushKey(
  subscriptionKey: ArrayBuffer | null | undefined,
  currentKey: string,
): boolean {
  if (!subscriptionKey) return false;
  const have = new Uint8Array(subscriptionKey);
  const want = pushKeyBytes(currentKey);
  if (have.length !== want.length) return false;
  return have.every((byte, i) => byte === want[i]);
}
