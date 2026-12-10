// Shareable team invite links. The app uses hash routing, so links look like <origin>/#/join/<code>.
export const PENDING_INVITE_KEY = 'auradesk-pending-invite';
const PUBLISHED_ORIGIN = 'https://auradesk.lovable.app';

export const buildInviteLink = (code: string): string => {
  let origin = PUBLISHED_ORIGIN;
  if (typeof window !== 'undefined') {
    const isNative = (window as any).Capacitor?.isNativePlatform?.() ?? false;
    const isWeb = window.location.protocol === 'http:' || window.location.protocol === 'https:';
    // Desktop and phone apps have no shareable address of their own.
    if (isWeb && !isNative) origin = window.location.origin;
  }
  return `${origin}/#/join/${code}`;
};

export const setPendingInvite = (code: string) => {
  try { localStorage.setItem(PENDING_INVITE_KEY, code); } catch (e) {}
};

export const takePendingInvite = (): string | null => {
  try {
    const code = localStorage.getItem(PENDING_INVITE_KEY);
    if (code) localStorage.removeItem(PENDING_INVITE_KEY);
    return code;
  } catch (e) {
    return null;
  }
};
