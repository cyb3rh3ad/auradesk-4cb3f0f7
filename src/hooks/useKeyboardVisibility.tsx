import { useSyncExternalStore } from 'react';
import { keyboardLayout, nextBaseline, visibleHeightAboveKeyboard, type ViewportSample } from '@/lib/keyboard';

/**
 * One shared watcher for the on-screen keyboard on touch devices.
 * While the keyboard is up it sets `data-keyboard="open"` and `--app-height` on <html> so the app
 * frame ends exactly at the keyboard, and `data-keyboard-compact` when very little height is left.
 */
type State = { open: boolean; compact: boolean };

let state: State = { open: false, compact: false };
let baseline: ViewportSample | null = null;
let started = false;
let reportedKeyboard = 0; // height reported by the phone app's keyboard plugin, 0 when closed
const listeners = new Set<() => void>();

const isEditable = (el: Element | null) =>
  el instanceof HTMLElement && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable);

function measure() {
  const vp = window.visualViewport;
  if (vp && vp.scale > 1.01) return; // pinch-zoom shrinks the visible area too
  const sample = { width: vp?.width ?? window.innerWidth, height: vp?.height ?? window.innerHeight };
  baseline = nextBaseline(baseline, sample);
  const visible = visibleHeightAboveKeyboard(baseline, sample.height, reportedKeyboard);
  const active = document.activeElement;
  const next = keyboardLayout(baseline, visible, isEditable(active));

  const root = document.documentElement;
  if (next.open) {
    root.dataset.keyboard = 'open';
    root.style.setProperty('--app-height', `${Math.round(visible)}px`);
    // iOS slides the page up under the keyboard instead of resizing it; keep the frame in place.
    if (window.scrollY !== 0 || (vp && vp.offsetTop !== 0)) window.scrollTo(0, 0);
    // Look at where the field being typed in really is, and bring it above the keyboard if it is not.
    const box = active!.getBoundingClientRect();
    if (box.bottom > visible || box.top < 0) active!.scrollIntoView({ block: 'nearest' });
  } else {
    delete root.dataset.keyboard;
    root.style.removeProperty('--app-height');
  }
  if (next.compact) root.dataset.keyboardCompact = 'true';
  else delete root.dataset.keyboardCompact;

  if (next.open !== state.open || next.compact !== state.compact) {
    state = next;
    listeners.forEach(listener => listener());
  }
}

/** Called once from main.tsx so every screen follows the keyboard, not only those that read the state. */
export function startKeyboardWatch() {
  start();
}

function start() {
  if (started || typeof window === 'undefined') return;
  started = true;
  if (!(navigator.maxTouchPoints > 0)) return; // no on-screen keyboard without touch
  measure();
  const soon = () => [0, 150, 350, 600].forEach(delay => setTimeout(measure, delay));
  document.addEventListener('focusin', soon);
  document.addEventListener('focusout', () => setTimeout(measure, 100));
  window.addEventListener('resize', measure);
  window.addEventListener('orientationchange', soon);
  // Sent by the keyboard plugin in the Android and iPhone apps.
  const shown = (event: Event) => {
    reportedKeyboard = Number((event as Event & { keyboardHeight?: number }).keyboardHeight) || 0;
    soon();
  };
  const hidden = () => { reportedKeyboard = 0; soon(); };
  window.addEventListener('keyboardWillShow', shown);
  window.addEventListener('keyboardDidShow', shown);
  window.addEventListener('keyboardWillHide', hidden);
  window.addEventListener('keyboardDidHide', hidden);
  // A home-screen app installed in full-screen mode gets no resize for the keyboard on Android.
  // There the browser can tell us exactly where the keyboard is instead.
  const virtualKeyboard = (navigator as Navigator & {
    virtualKeyboard?: EventTarget & { overlaysContent: boolean; boundingRect: DOMRect };
  }).virtualKeyboard;
  if (virtualKeyboard && window.matchMedia('(display-mode: fullscreen)').matches) {
    virtualKeyboard.overlaysContent = true;
    virtualKeyboard.addEventListener('geometrychange', () => {
      reportedKeyboard = virtualKeyboard.boundingRect?.height || 0;
      soon();
    });
  }
  window.visualViewport?.addEventListener('resize', measure);
  window.visualViewport?.addEventListener('scroll', measure);
}

function subscribe(listener: () => void) {
  start();
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

/** True while the on-screen keyboard is up. */
export const useKeyboardVisibility = () =>
  useSyncExternalStore(subscribe, () => state.open, () => false);
