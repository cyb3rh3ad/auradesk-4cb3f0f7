// One upload path for chat attachments and the Files page. Files are sent exactly as
// picked (never resized or re-encoded), in one request straight to the storage host,
// which is the fastest route. If the connection drops on a big file, the upload switches
// to resumable pieces, so it continues from where it stopped instead of starting over.
import { SUPABASE_URL, SUPABASE_ANON_KEY } from '@/lib/supabase-config';
import { formatFileSize } from '@/lib/fileNames';

/** Piece size for resumable uploads; storage accepts exactly this size. */
export const CHUNK_BYTES = 6 * 1024 * 1024;
/** From this size, a dropped upload continues in pieces rather than being sent again. */
export const RESUME_FROM_BYTES = 32 * 1024 * 1024;
/** How many files travel at the same time. */
export const PARALLEL_UPLOADS = 3;
/** Tries in a row without any progress before an upload gives up. */
export const MAX_RETRIES = 8;

/** The storage host, which takes large files faster than the general backend address. */
export function storageBase(apiUrl: string): string {
  const clean = apiUrl.replace(/\/+$/, '');
  const match = clean.match(/^https:\/\/([a-z0-9]+)\.supabase\.co$/);
  return match ? `https://${match[1]}.storage.supabase.co` : clean;
}

/** Wait before the next try: 1 s, 2 s, 4 s … at most 20 s. */
export function retryDelayMs(attempt: number): number {
  return Math.min(1000 * 2 ** Math.max(0, attempt), 20_000);
}

/** Where the piece starting at `offset` ends. */
export function chunkEnd(offset: number, size: number): number {
  return Math.min(offset + CHUNK_BYTES, size);
}

export function timeLeftText(seconds: number): string {
  const s = Math.max(1, Math.round(seconds));
  if (s < 60) return `${s} s left`;
  if (s < 3600) return `${Math.round(s / 60)} min left`;
  const h = Math.floor(s / 3600);
  const m = Math.round((s % 3600) / 60);
  return m ? `${h} h ${m} min left` : `${h} h left`;
}

/** "312.0 MB of 1.2 GB · 24.0 MB/s · 37 s left" */
export function transferNote(sent: number, total: number, bytesPerSecond: number): string {
  const base = `${formatFileSize(Math.min(sent, total))} of ${formatFileSize(total)}`;
  if (!(bytesPerSecond > 0) || sent >= total) return base;
  return `${base} · ${formatFileSize(bytesPerSecond)}/s · ${timeLeftText((total - sent) / bytesPerSecond)}`;
}

export function transferPercent(sent: number, total: number): number {
  return total > 0 ? Math.min(100, Math.floor((sent / total) * 100)) : 0;
}

/** Speed over the last few seconds, from "bytes sent so far" readings. */
export function speedMeter(windowMs = 4000) {
  const samples: Array<[number, number]> = [];
  return (sent: number, now: number): number => {
    samples.push([now, sent]);
    while (samples.length > 2 && now - samples[0][0] > windowMs) samples.shift();
    const [t0, b0] = samples[0];
    return now - t0 < 250 ? 0 : Math.max(0, ((sent - b0) * 1000) / (now - t0));
  };
}

/** Runs `work` over the items, a few at a time, keeping each result at its item's place. */
export async function runPool<T, R>(items: T[], limit: number, work: (item: T, index: number) => Promise<R>): Promise<R[]> {
  const results = new Array<R>(items.length);
  let next = 0;
  const runner = async () => {
    while (next < items.length) {
      const i = next++;
      results[i] = await work(items[i], i);
    }
  };
  await Promise.all(Array.from({ length: Math.max(1, Math.min(limit, items.length)) }, runner));
  return results;
}

export function uploadErrorText(status: number, body: string): string {
  let message = '';
  try {
    const parsed = JSON.parse(body);
    message = parsed?.message || parsed?.error || '';
  } catch { /* not JSON */ }
  if (status === 413 || /maximum allowed size|too large/i.test(message)) return 'This file is too large.';
  if (/row-level security|unauthorized/i.test(message)) return 'Your storage is full, or you are not allowed to add files here.';
  return message || 'The upload failed. Check your connection and try again.';
}

class ConnectionLost extends Error {
  constructor() {
    super('The connection was lost during the upload.');
    this.name = 'ConnectionLost';
  }
}

const cancelled = () => new DOMException('Upload cancelled', 'AbortError');

interface Reply {
  status: number;
  text: string;
  header: (name: string) => string | null;
}

function request(
  method: string,
  url: string,
  headers: Record<string, string>,
  body: Blob | null,
  signal?: AbortSignal,
  onSent?: (bytes: number) => void,
): Promise<Reply> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(cancelled());
    const xhr = new XMLHttpRequest();
    const abort = () => xhr.abort();
    const done = () => signal?.removeEventListener('abort', abort);
    signal?.addEventListener('abort', abort);
    if (onSent) xhr.upload.onprogress = (e) => onSent(e.loaded);
    xhr.onload = () => {
      done();
      resolve({ status: xhr.status, text: xhr.responseText, header: (name) => xhr.getResponseHeader(name) });
    };
    xhr.onerror = () => { done(); reject(new ConnectionLost()); };
    xhr.ontimeout = () => { done(); reject(new ConnectionLost()); };
    xhr.onabort = () => { done(); reject(cancelled()); };
    xhr.open(method, url);
    for (const [name, value] of Object.entries(headers)) xhr.setRequestHeader(name, value);
    xhr.send(body);
  });
}

/** Waits, and when the device is offline, until it is back online (at most a minute). */
function pause(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(cancelled());
    const offline = typeof navigator !== 'undefined' && navigator.onLine === false;
    const finish = () => {
      clearTimeout(timer);
      window.removeEventListener('online', finish);
      signal?.removeEventListener('abort', stop);
      resolve();
    };
    const stop = () => {
      clearTimeout(timer);
      window.removeEventListener('online', finish);
      reject(cancelled());
    };
    const timer = setTimeout(finish, offline ? 60_000 : ms);
    if (offline) window.addEventListener('online', finish);
    signal?.addEventListener('abort', stop, { once: true });
  });
}

const ok = (r: Reply) => r.status >= 200 && r.status < 300;
const alreadyThere = (r: Reply) => r.status === 409 || /duplicate|already exists/i.test(r.text);
const encodePath = (path: string) => path.split('/').map(encodeURIComponent).join('/');
const base64 = (text: string) => btoa(String.fromCharCode(...new TextEncoder().encode(text)));

export interface UploadJob {
  bucket: string;
  /** Address inside the bucket. */
  path: string;
  file: File | Blob;
  /** A valid sign-in token; asked again before every request, since a long upload outlives one. */
  getToken: () => Promise<string>;
  /** A resumed durable job may already have reached storage before the app closed. */
  mayAlreadyExist?: boolean;
  /** Bytes of this file sent so far. */
  onProgress?: (sentBytes: number) => void;
  signal?: AbortSignal;
}

/** Sends one file to storage untouched. Rejects with an `AbortError` when cancelled. */
export async function uploadToStorage(job: UploadJob): Promise<void> {
  const { file, signal, onProgress } = job;
  const base = storageBase(SUPABASE_URL);
  const type = (file as File).type || 'application/octet-stream';
  const auth = async () => ({ Authorization: `Bearer ${await job.getToken()}`, apikey: SUPABASE_ANON_KEY });
  const refuse = (r: Reply) => new Error(uploadErrorText(r.status, r.text));

  const whole = async (again: boolean) => {
    const r = await request(
      'POST',
      `${base}/storage/v1/object/${job.bucket}/${encodePath(job.path)}`,
      { ...(await auth()), 'x-upsert': 'false', 'cache-control': 'max-age=3600', 'Content-Type': type },
      file,
      signal,
      onProgress,
    );
    // On a second try, "already there" means the first one arrived and only its answer was lost.
    if (ok(r) || (again && alreadyThere(r))) return;
    throw refuse(r);
  };

  const inPieces = async () => {
    const tus = { 'Tus-Resumable': '1.0.0' };
    let created: Reply | null = null;
    for (let attempt = 0; !created; attempt++) {
      try {
        created = await request('POST', `${base}/storage/v1/upload/resumable`, {
          ...(await auth()),
          ...tus,
          'x-upsert': 'false',
          'Upload-Length': String(file.size),
          'Upload-Metadata': [
            `bucketName ${base64(job.bucket)}`,
            `objectName ${base64(job.path)}`,
            `contentType ${base64(type)}`,
            `cacheControl ${base64('3600')}`,
          ].join(','),
        }, null, signal);
      } catch (error) {
        if (!(error instanceof ConnectionLost) || attempt >= MAX_RETRIES) throw error;
        await pause(retryDelayMs(attempt), signal);
      }
    }
    if (alreadyThere(created)) return;
    const location = created.header('Location');
    if (created.status !== 201 || !location) throw refuse(created);
    const url = new URL(location, base).toString();

    let offset = 0;
    let attempt = 0;
    while (offset < file.size) {
      try {
        const start = offset;
        const r = await request(
          'PATCH',
          url,
          { ...(await auth()), ...tus, 'Upload-Offset': String(start), 'Content-Type': 'application/offset+octet-stream' },
          file.slice(start, chunkEnd(start, file.size)),
          signal,
          (sent) => onProgress?.(start + sent),
        );
        if (r.status === 204) {
          offset = Number(r.header('Upload-Offset')) || chunkEnd(start, file.size);
          attempt = 0;
          onProgress?.(offset);
          continue;
        }
        if (r.status !== 409 && r.status < 500) throw refuse(r);
        throw new ConnectionLost();
      } catch (error) {
        if (!(error instanceof ConnectionLost) || attempt >= MAX_RETRIES) throw error;
        await pause(retryDelayMs(attempt++), signal);
        // Ask storage how much it has, and carry on from there.
        try {
          const head = await request('HEAD', url, { ...(await auth()), ...tus }, null, signal);
          if (ok(head)) offset = Number(head.header('Upload-Offset')) || 0;
          else if (head.status === 404 || head.status === 410) throw new Error('The upload expired. Please send the file again.');
        } catch (inner) {
          if (!(inner instanceof ConnectionLost)) throw inner;
        }
        onProgress?.(offset);
      }
    }
  };

  try {
    await whole(job.mayAlreadyExist === true);
  } catch (error) {
    if (!(error instanceof ConnectionLost)) throw error;
    onProgress?.(0);
    if (file.size >= RESUME_FROM_BYTES) return inPieces();
    for (let attempt = 0; ; attempt++) {
      await pause(retryDelayMs(attempt), signal);
      try {
        return await whole(true);
      } catch (again) {
        if (!(again instanceof ConnectionLost) || attempt >= 2) throw again;
      }
    }
  }
}
