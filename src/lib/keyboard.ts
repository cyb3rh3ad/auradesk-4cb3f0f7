export interface ViewportSample {
  width: number;
  height: number;
}

/** Below this much visible height with the keyboard up, the top bar steps aside too. */
export const COMPACT_VISIBLE_HEIGHT = 420;

/**
 * The tallest visible area seen in the current orientation. A different width means the device
 * was rotated (or the window changed), so the old height no longer applies.
 */
export function nextBaseline(previous: ViewportSample | null, now: ViewportSample): ViewportSample {
  if (!previous || Math.round(previous.width) !== Math.round(now.width)) return now;
  return { width: now.width, height: Math.max(previous.height, now.height) };
}

/**
 * How much of the screen the on-screen keyboard has taken, or 0 when it is closed.
 * Measured against the tallest area seen, not the window height: on Android and in the phone apps
 * the window itself shrinks with the keyboard, so comparing against it never sees a keyboard.
 * Small changes (address bar, system bar, hardware-keyboard strip) do not count.
 */
export function keyboardInset(baseline: ViewportSample | null, visibleHeight: number, editableFocused: boolean): number {
  if (!baseline || !editableFocused) return 0;
  const lost = baseline.height - visibleHeight;
  const threshold = Math.min(200, Math.max(120, baseline.height * 0.2));
  return lost > threshold ? lost : 0;
}

export function keyboardLayout(baseline: ViewportSample | null, visibleHeight: number, editableFocused: boolean) {
  const open = keyboardInset(baseline, visibleHeight, editableFocused) > 0;
  return { open, compact: open && visibleHeight < COMPACT_VISIBLE_HEIGHT };
}

/**
 * The height really left above the keyboard. The phone apps report the keyboard's height themselves;
 * when the window did not shrink for it (newer Android draws the keyboard over the app), take the
 * reported height off the full height instead of trusting the unchanged measurement.
 */
export function visibleHeightAboveKeyboard(baseline: ViewportSample | null, measuredHeight: number, reportedKeyboardHeight: number): number {
  if (!baseline || reportedKeyboardHeight <= 0) return measuredHeight;
  const alreadyLost = baseline.height - measuredHeight;
  if (alreadyLost >= reportedKeyboardHeight * 0.5) return measuredHeight;
  return Math.max(0, baseline.height - reportedKeyboardHeight);
}
