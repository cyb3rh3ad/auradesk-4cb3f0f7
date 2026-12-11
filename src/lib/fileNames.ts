// How the Files page names things. Storage only accepts plain characters in a file's
// address, so the real name is stored in a reversible plain form and shown decoded.

export const MAX_UPLOAD_BYTES = 5 * 1024 * 1024 * 1024; // the platform's largest single file
export const STORAGE_LIMIT_GB: Record<string, number> = { free: 100, advanced: 1024, professional: 10240 };

const SAFE = /[A-Za-z0-9._ ()-]/;
const MAX_STORED_NAME = 400;

function encode(name: string): string {
  const bytes = new TextEncoder().encode(name);
  let out = '';
  for (const b of bytes) {
    const ch = String.fromCharCode(b);
    out += b < 128 && SAFE.test(ch) ? ch : `=${b.toString(16).toUpperCase().padStart(2, '0')}`;
  }
  return out;
}

/** The name a file is stored under: time stamp, then the real name in plain characters. */
export function storedFileName(name: string, now: number): string {
  let clean = (name.normalize('NFC').trim() || 'file').replace(/[\u0000-\u001f]/g, '');
  const dot = clean.lastIndexOf('.');
  const ext = dot > 0 ? clean.slice(dot) : '';
  let stem = Array.from(ext ? clean.slice(0, dot) : clean);
  while (encode(clean).length > MAX_STORED_NAME && stem.length > 1) {
    stem = stem.slice(0, -1);
    clean = stem.join('') + ext;
  }
  return `${now}-${encode(clean)}`;
}

/** The name to show for a stored file; names from before this scheme pass through. */
export function displayFileName(stored: string): string {
  const name = stored.replace(/^\d{13}-/, '');
  if (!name) return stored;
  try {
    return name.replace(/(=[0-9A-F]{2})+/g, (run) => {
      const bytes = new Uint8Array(run.split('=').slice(1).map((h) => parseInt(h, 16)));
      return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    });
  } catch {
    return name;
  }
}

export type FileKind = 'image' | 'video' | 'audio' | 'pdf' | 'code' | 'other';

const KINDS: Record<Exclude<FileKind, 'other'>, string[]> = {
  image: ['jpg', 'jpeg', 'png', 'gif', 'webp', 'svg', 'bmp', 'avif'],
  video: ['mp4', 'mov', 'webm', 'm4v'],
  audio: ['mp3', 'wav', 'ogg', 'flac', 'aac', 'm4a'],
  pdf: ['pdf'],
  code: ['js', 'ts', 'tsx', 'jsx', 'py', 'html', 'css', 'json', 'xml'],
};

export function fileKind(name: string): FileKind {
  const ext = name.includes('.') ? name.split('.').pop()!.toLowerCase() : '';
  for (const kind of Object.keys(KINDS) as Array<keyof typeof KINDS>) {
    if (KINDS[kind].includes(ext)) return kind;
  }
  return 'other';
}

/** Kinds the page can show without downloading. */
export function canPreview(name: string): boolean {
  const kind = fileKind(name);
  return kind === 'image' || kind === 'video' || kind === 'audio' || kind === 'pdf';
}

export function formatFileSize(bytes: number): string {
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  let value = Math.max(0, bytes || 0);
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit++;
  }
  return `${unit === 0 ? value : value.toFixed(value >= 100 ? 0 : 1)} ${units[unit]}`;
}

/** Why a file cannot be uploaded, or null when it can. */
export function uploadProblem(size: number, usedBytes: number, limitBytes: number): string | null {
  if (size > MAX_UPLOAD_BYTES) return 'Files can be up to 5 GB each.';
  if (usedBytes + size > limitBytes) return `Not enough storage left (${formatFileSize(Math.max(0, limitBytes - usedBytes))} free).`;
  return null;
}
