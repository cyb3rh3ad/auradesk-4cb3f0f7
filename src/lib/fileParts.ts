// Massive files travel as parts: the file is cut into pieces, each piece is packed
// (losslessly, like a zip) when that makes it smaller, and the receiving side unpacks the
// pieces and joins them back into the exact original. This is also how a file larger than
// one stored object may be (5 GB) gets through at all.
//
// Videos, photos and zip files are already packed, so packing them again saves nothing and
// they would lose in-chat playback; they stay one untouched file unless they exceed 5 GB.
import { supabase } from '@/integrations/supabase/client';
import { SUPABASE_URL, SUPABASE_ANON_KEY } from '@/lib/supabase-config';
import { PARALLEL_UPLOADS, runPool, storageBase, uploadToStorage } from '@/lib/upload';

const MB = 1024 * 1024;

/** The folder of a file stored in parts ends with this. */
export const PARTS_SUFFIX = '.auraparts';
export const MANIFEST_NAME = 'manifest.json';
/** Size of one piece before packing. */
export const PART_BYTES = 32 * MB;
/** The largest file storage keeps as one object. */
export const SINGLE_FILE_BYTES = 5 * 1024 * MB;
/** From this size any file is tried for packing, even one that opens inside the app. */
export const COMPRESS_FROM_BYTES = 256 * MB;
/** From this size a file that does not open inside the app (documents, data, project files) is tried for packing. */
export const PACK_FROM_BYTES = 8 * MB;
/** Packing must shrink a sample to at most this share of its size to be worth it. */
export const WORTH_COMPRESSING = 0.9;
/** A packed piece is kept only if it is at most this share of the plain piece. */
const KEEP_PACKED = 0.97;
const SAMPLE_BYTES = MB;

export interface PartsManifest {
  v: 1;
  name: string;
  /** Size of the original file. */
  size: number;
  type: string;
  partBytes: number;
  /** Stored size of each piece and whether it is packed. */
  parts: Array<{ bytes: number; gzip: boolean }>;
}

export const partCount = (size: number) => Math.max(1, Math.ceil(size / PART_BYTES));
export const partRange = (index: number, size: number): [number, number] => [index * PART_BYTES, Math.min((index + 1) * PART_BYTES, size)];
export const partName = (index: number) => String(index).padStart(6, '0');
export const manifestPath = (folder: string) => `${folder}/${MANIFEST_NAME}`;
export const isPartsPath = (path: string | null | undefined) => !!path && path.endsWith(`${PARTS_SUFFIX}/${MANIFEST_NAME}`);

const OPENS_IN_APP = /\.(jpe?g|png|gif|webp|avif|heic|heif|bmp|svg|mp4|m4v|mov|webm|mkv|avi|mp3|m4a|aac|ogg|oga|opus|wav|flac|pdf)$/i;

/** Photos, videos, sound and PDFs are shown or played inside the app, which a file in parts cannot be. */
export const opensInApp = (file: { name: string; type?: string }) =>
  /^(image|video|audio)\//.test(file.type || '') || file.type === 'application/pdf' || OPENS_IN_APP.test(file.name);

/** The size from which this file is worth sampling for packing. */
export const packFrom = (file: { name: string; type?: string }) => (opensInApp(file) ? COMPRESS_FROM_BYTES : PACK_FROM_BYTES);

/**
 * Whether a file goes in parts: always above 5 GB, otherwise only when packing really shrinks it.
 * `from` is the size packing starts at for this file (`packFrom`).
 */
export function shouldSplit(size: number, sampleRatio: number | null, from: number = COMPRESS_FROM_BYTES): boolean {
  if (size > SINGLE_FILE_BYTES) return true;
  return size >= from && sampleRatio !== null && sampleRatio <= WORTH_COMPRESSING;
}

/** Files page: the folder name carries the original size, so listing needs no extra requests. */
export const partsFolderName = (stored: string, size: number) => `${stored}.${size}${PARTS_SUFFIX}`;

export function parsePartsFolder(folder: string): { stored: string; size: number; createdMs: number } | null {
  const match = folder.match(/^((\d{13})-.+)\.(\d+)\.auraparts$/);
  return match ? { stored: match[1], size: Number(match[3]), createdMs: Number(match[2]) } : null;
}

export const canPack = () => typeof CompressionStream !== 'undefined';

const pack = (blob: Blob) => new Response(blob.stream().pipeThrough(new CompressionStream('gzip'))).blob();

/** How small three samples (start, middle, end) get when packed: 0.3 = 30 % of the size. Null when this browser cannot pack. */
export async function sampleRatio(file: Blob): Promise<number | null> {
  if (!canPack() || file.size === 0) return null;
  const starts = [0, Math.max(0, Math.floor(file.size / 2) - SAMPLE_BYTES / 2), Math.max(0, file.size - SAMPLE_BYTES)];
  let plain = 0;
  let packed = 0;
  for (const start of starts) {
    const sample = file.slice(start, Math.min(file.size, start + SAMPLE_BYTES));
    plain += sample.size;
    packed += (await pack(sample)).size;
  }
  return plain > 0 ? packed / plain : null;
}

export async function sessionToken(): Promise<string> {
  const { data } = await supabase.auth.getSession();
  if (!data.session?.access_token) throw new Error('You are signed out. Sign in and try again.');
  return data.session.access_token;
}

const cancelled = () => new DOMException('Cancelled', 'AbortError');

// At most a few pieces are held in memory at once, however many files are being sent.
let freeSlots = PARALLEL_UPLOADS;
const waiting: Array<() => void> = [];
async function withSlot<T>(work: () => Promise<T>): Promise<T> {
  if (freeSlots > 0) freeSlots--;
  else await new Promise<void>((go) => waiting.push(go));
  try {
    return await work();
  } finally {
    const next = waiting.shift();
    if (next) next();
    else freeSlots++;
  }
}

export interface PartsUpload {
  bucket: string;
  /** Folder that will hold the pieces; must end with `PARTS_SUFFIX`. */
  folder: string;
  file: File;
  /** Pack pieces that get smaller. */
  compress: boolean;
  /** Bytes of the original file that are through so far. */
  onProgress?: (sentBytes: number) => void;
  signal?: AbortSignal;
  /** Durable jobs reuse their addresses and keep pieces that arrived before an interruption. */
  resumeExisting?: boolean;
  preserveOnFailure?: boolean;
}

/** Uploads parts and returns the manifest address; durable jobs may keep finished pieces for their next try. */
export async function uploadInParts(job: PartsUpload): Promise<string> {
  const { bucket, folder, file, signal, onProgress } = job;
  const count = partCount(file.size);
  const sent = new Array<number>(count).fill(0);
  const report = () => onProgress?.(sent.reduce((sum, b) => sum + b, 0));
  const stop = new AbortController();
  const onAbort = () => stop.abort();
  signal?.addEventListener('abort', onAbort);
  if (signal?.aborted) stop.abort();

  try {
    const parts = await runPool(Array.from({ length: count }, (_, i) => i), PARALLEL_UPLOADS, (i) => withSlot(async () => {
      if (stop.signal.aborted) throw cancelled();
      const [from, to] = partRange(i, file.size);
      const plain = file.slice(from, to);
      let body: Blob = plain;
      let gzip = false;
      if (job.compress && canPack()) {
        const packed = await pack(plain);
        if (packed.size <= plain.size * KEEP_PACKED) {
          body = packed;
          gzip = true;
        }
      }
      await uploadToStorage({
        bucket,
        path: `${folder}/${partName(i)}`,
        file: body,
        getToken: sessionToken,
        signal: stop.signal,
        mayAlreadyExist: job.resumeExisting,
        onProgress: (bytes) => {
          sent[i] = body.size > 0 ? (bytes / body.size) * plain.size : plain.size;
          report();
        },
      });
      sent[i] = plain.size;
      report();
      return { bytes: body.size, gzip };
    }));

    const manifest: PartsManifest = { v: 1, name: file.name, size: file.size, type: file.type || 'application/octet-stream', partBytes: PART_BYTES, parts };
    await uploadToStorage({
      bucket,
      path: manifestPath(folder),
      file: new Blob([JSON.stringify(manifest)], { type: 'application/json' }),
      getToken: sessionToken,
      signal: stop.signal,
      mayAlreadyExist: job.resumeExisting,
    });
    return manifestPath(folder);
  } catch (error) {
    stop.abort();
    if (!job.preserveOnFailure) removeParts(bucket, folder).catch(() => { /* best effort */ });
    throw error;
  } finally {
    signal?.removeEventListener('abort', onAbort);
  }
}

/** Deletes every piece of a file stored in parts. */
export async function removeParts(bucket: string, folder: string): Promise<void> {
  for (;;) {
    const { data, error } = await supabase.storage.from(bucket).list(folder, { limit: 1000 });
    if (error) throw error;
    if (!data || data.length === 0) return;
    const { data: removed, error: failed } = await supabase.storage.from(bucket).remove(data.map((f) => `${folder}/${f.name}`));
    if (failed) throw failed;
    if (!removed || removed.length === 0) throw new Error('Nothing was removed');
  }
}

export function saveBlob(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}

interface Sink {
  write: (piece: Blob) => Promise<void>;
  close: (type: string) => Promise<void>;
  abort: () => Promise<void>;
}

/** Where the joined file goes: straight to disk where the browser can, otherwise collected and saved at the end. */
async function openSink(name: string): Promise<Sink> {
  const picker = (window as any).showSaveFilePicker;
  if (typeof picker === 'function') {
    try {
      const handle = await picker.call(window, { suggestedName: name });
      const writer = await handle.createWritable();
      return {
        write: (piece) => writer.write(piece),
        close: () => writer.close(),
        abort: () => writer.abort().catch(() => { /* already closed */ }),
      };
    } catch (error: any) {
      if (error?.name === 'AbortError') throw cancelled();
      // Not allowed here (for example inside a frame): collect in the browser instead.
    }
  }
  const pieces: Blob[] = [];
  return {
    write: async (piece) => { pieces.push(piece); },
    close: async (type) => saveBlob(new Blob(pieces, { type }), name),
    abort: async () => { pieces.length = 0; },
  };
}

export interface PartsDownload {
  bucket: string;
  /** Address of the file's manifest. */
  manifest: string;
  /** Name to save under. */
  name: string;
  /** Bytes of the original file received so far, and its full size. */
  onProgress?: (receivedBytes: number, totalBytes: number) => void;
  signal?: AbortSignal;
}

/** Fetches the parts, unpacks them and saves the original file. Call it straight from a click. */
export async function downloadParts(job: PartsDownload): Promise<void> {
  const { bucket, signal, onProgress } = job;
  // First, while the click still counts: ask where to save.
  const sink = await openSink(job.name);
  try {
    const base = `${storageBase(SUPABASE_URL)}/storage/v1/object/authenticated/${bucket}/`;
    const get = async (path: string) => {
      const reply = await fetch(base + path.split('/').map(encodeURIComponent).join('/'), {
        headers: { Authorization: `Bearer ${await sessionToken()}`, apikey: SUPABASE_ANON_KEY },
        signal,
      });
      if (!reply.ok || !reply.body) throw new Error(reply.status === 404 || reply.status === 400 ? 'This file is no longer available.' : 'The download failed. Please try again.');
      return reply;
    };

    const manifest = (await (await get(job.manifest)).json()) as PartsManifest;
    if (manifest?.v !== 1 || !Array.isArray(manifest.parts) || manifest.parts.length !== Math.max(1, Math.ceil(manifest.size / manifest.partBytes))) {
      throw new Error('This file cannot be opened by this version of the app.');
    }
    const folder = job.manifest.slice(0, -(MANIFEST_NAME.length + 1));
    const got = new Array<number>(manifest.parts.length).fill(0);
    const report = () => onProgress?.(got.reduce((sum, b) => sum + b, 0), manifest.size);
    report();

    const fetchPart = async (i: number): Promise<Blob> => {
      const part = manifest.parts[i];
      const plainSize = Math.min((i + 1) * manifest.partBytes, manifest.size) - i * manifest.partBytes;
      const reply = await get(`${folder}/${partName(i)}`);
      let received = 0;
      let stream: ReadableStream<Uint8Array> = reply.body!.pipeThrough(new TransformStream<Uint8Array, Uint8Array>({
        transform(chunk, controller) {
          received += chunk.byteLength;
          got[i] = part.bytes > 0 ? Math.min(1, received / part.bytes) * plainSize : plainSize;
          report();
          controller.enqueue(chunk);
        },
      }));
      if (part.gzip) {
        if (typeof DecompressionStream === 'undefined') throw new Error('This browser is too old to open this file. Please update it.');
        stream = stream.pipeThrough(new DecompressionStream('gzip') as unknown as TransformStream<Uint8Array, Uint8Array>);
      }
      const piece = await new Response(stream).blob();
      if (piece.size !== plainSize) throw new Error('Part of this file arrived damaged. Please try again.');
      got[i] = plainSize;
      report();
      return piece;
    };

    // A few pieces at a time, written in order, so memory stays small however big the file is.
    for (let start = 0; start < manifest.parts.length; start += PARALLEL_UPLOADS) {
      const indexes = manifest.parts.slice(start, start + PARALLEL_UPLOADS).map((_, k) => start + k);
      const pieces = await Promise.all(indexes.map(fetchPart));
      for (const piece of pieces) await sink.write(piece);
    }
    await sink.close(manifest.type);
  } catch (error) {
    await sink.abort();
    throw error;
  }
}
