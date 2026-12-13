/** What decides whether this device can show its own screen in a call. */
export interface DeviceInfo {
  /** The browser offers screen capture at all. */
  hasDisplayCapture: boolean;
  userAgent: string;
  maxTouchPoints: number;
}

/** Phones and tablets, including iPads that introduce themselves as a Mac. */
export const isHandheld = (d: DeviceInfo) =>
  /Android|iPhone|iPad|iPod|Mobile/i.test(d.userAgent) || (/Macintosh/i.test(d.userAgent) && d.maxTouchPoints > 1);

/**
 * Any device whose browser offers screen capture may share: computers, and iPhones and iPads from iOS 27.
 * Android browsers and the Android app do not offer it, so they show the camera instead; a browser that
 * offers it and then fails is moved to the camera by the call room.
 */
export const canShareScreen = (d: DeviceInfo) => d.hasDisplayCapture;

/** How the person who asked for help shows the problem: their screen, or their camera where no screen can be shared. */
export const helpShowMode = (d: DeviceInfo): 'screen' | 'camera' => (canShareScreen(d) ? 'screen' : 'camera');

export const thisDevice = (): DeviceInfo => ({
  hasDisplayCapture: typeof navigator !== 'undefined' && !!navigator.mediaDevices?.getDisplayMedia,
  userAgent: typeof navigator !== 'undefined' ? navigator.userAgent : '',
  maxTouchPoints: typeof navigator !== 'undefined' ? navigator.maxTouchPoints || 0 : 0,
});

/** The line on the "Ready to help" call, so the person knows what answering will show. */
export const helpAnswerNote = (d: DeviceInfo) =>
  helpShowMode(d) === 'screen'
    ? 'Ready to help — answer to talk and share your screen'
    : 'Ready to help — answer to talk and show the problem with your camera';
