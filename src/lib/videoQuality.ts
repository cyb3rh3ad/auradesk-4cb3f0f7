/** How good a picture a person sends from their camera in a call. */
export type VideoQualityChoice = 'auto' | 'hd' | 'standard' | 'saver';

/** What Auto is sending right now, from best to most careful. */
export type SendLevel = 'high' | 'medium' | 'low';

export interface VideoSettings {
  width: number;
  height: number;
  /** Bits per second the camera picture may use. */
  maxBitrate: number;
  maxFramerate: number;
}

export const VIDEO_QUALITY_CHOICES: VideoQualityChoice[] = ['auto', 'hd', 'standard', 'saver'];
export const DEFAULT_VIDEO_QUALITY: VideoQualityChoice = 'auto';
const STORAGE_KEY = 'auradesk-video-quality';

const SETTINGS: Record<Exclude<VideoQualityChoice, 'auto'>, VideoSettings> = {
  hd: { width: 1920, height: 1080, maxBitrate: 4_000_000, maxFramerate: 30 },
  standard: { width: 1280, height: 720, maxBitrate: 2_000_000, maxFramerate: 30 },
  saver: { width: 640, height: 360, maxBitrate: 500_000, maxFramerate: 20 },
};

/** Auto starts from the standard picture and steps down by itself when the connection is weak. */
export const videoSettings = (choice: VideoQualityChoice): VideoSettings =>
  SETTINGS[choice === 'auto' ? 'standard' : choice];

export const videoQualityLabel = (choice: VideoQualityChoice): string =>
  ({ auto: 'Auto', hd: 'HD (1080p)', standard: 'Standard (720p)', saver: 'Data saver (360p)' })[choice];

export const videoQualityHint = (choice: VideoQualityChoice): string =>
  ({
    auto: 'Adjusts to your connection',
    hd: 'Sharpest picture, needs a fast connection',
    standard: 'Clear picture for most connections',
    saver: 'Uses the least data',
  })[choice];

/**
 * What Auto sends for the connection the call reports: full picture while it is fine,
 * a lighter one when it is weak, the lightest when it is nearly gone.
 */
export const autoSendLevel = (connection: string | undefined): SendLevel => {
  if (connection === 'poor') return 'medium';
  if (connection === 'lost') return 'low';
  return 'high';
};

export const sendLevelNote = (level: SendLevel): string =>
  level === 'high'
    ? 'Sending a clear picture'
    : level === 'medium'
      ? 'Weak connection: sending a lighter picture'
      : 'Very weak connection: sending the lightest picture';

export const isVideoQualityChoice = (value: unknown): value is VideoQualityChoice =>
  typeof value === 'string' && (VIDEO_QUALITY_CHOICES as string[]).includes(value);

/** The choice is remembered on this device, since connections differ per device. */
export const loadVideoQuality = (storage: Pick<Storage, 'getItem'> | undefined = safeStorage()): VideoQualityChoice => {
  try {
    const saved = storage?.getItem(STORAGE_KEY);
    return isVideoQualityChoice(saved) ? saved : DEFAULT_VIDEO_QUALITY;
  } catch {
    return DEFAULT_VIDEO_QUALITY;
  }
};

export const saveVideoQuality = (choice: VideoQualityChoice, storage: Pick<Storage, 'setItem'> | undefined = safeStorage()) => {
  try {
    storage?.setItem(STORAGE_KEY, choice);
  } catch {
    /* private mode: the choice lasts for this call only */
  }
};

function safeStorage(): Storage | undefined {
  try {
    return typeof localStorage === 'undefined' ? undefined : localStorage;
  } catch {
    return undefined;
  }
}
