// Durable upload jobs. The file itself, its destination and its stable storage address are
// saved before sending starts, so an interrupted app can carry on without asking for the file
// again. IndexedDB is device-local; jobs are always filtered by the signed-in account.
import { supabase } from '@/integrations/supabase/client';

const DB_NAME = 'auradesk-background-uploads';
const STORE = 'jobs';

export type UploadDestination = 'chat' | 'files';
export type UploadPhase = 'queued' | 'uploaded' | 'failed';

export interface PendingUpload {
  id: string;
  groupId: string;
  userId: string;
  destination: UploadDestination;
  bucket: 'chat-files' | 'user-files';
  /** Stable base address, or the complete address for an ordinary file. */
  path: string;
  /** Complete address once the upload route has been chosen. */
  finalPath?: string;
  /** Files-page parts folders also carry the original size for cheap listing. */
  partsFolder?: string;
  parts?: boolean;
  file: File;
  conversationId?: string;
  voiceDurationMs?: number;
  createdAt: number;
  position: number;
  phase: UploadPhase;
  sentBytes: number;
  nextAttemptAt: number;
  error?: string;
  errorShown?: boolean;
  /** Public-looking locator used by chat messages; the bucket itself stays private. */
  url?: string;
}

export interface UploadSummary {
  count: number;
  failed: number;
  waiting: number;
  sentBytes: number;
  totalBytes: number;
  percent: number;
}

export function summarizeUploads(jobs: PendingUpload[]): UploadSummary {
  const sentBytes = jobs.reduce((sum, job) => sum + Math.min(job.file.size, job.phase === 'uploaded' ? job.file.size : job.sentBytes), 0);
  const totalBytes = jobs.reduce((sum, job) => sum + job.file.size, 0);
  return {
    count: jobs.length,
    failed: jobs.filter((job) => job.phase === 'failed').length,
    waiting: jobs.filter((job) => job.phase !== 'failed' && job.nextAttemptAt > Date.now()).length,
    sentBytes,
    totalBytes,
    percent: totalBytes > 0 ? Math.min(100, Math.floor((sentBytes / totalBytes) * 100)) : 0,
  };
}

/** A job found after a restart must never repeat a delivery that already finished. */
export function recoveredUpload(job: PendingUpload): PendingUpload {
  return {
    ...job,
    sentBytes: 0,
    // Uploaded means storage finished, but its chat message may still need delivering.
    phase: job.phase === 'uploaded' ? 'uploaded' : job.phase === 'failed' ? 'failed' : 'queued',
    nextAttemptAt: job.phase === 'failed' ? job.nextAttemptAt : 0,
    error: undefined,
  };
}

export function attachmentContent(job: Pick<PendingUpload, 'file' | 'voiceDurationMs' | 'url'>): string {
  if (!job.url) throw new Error('The uploaded file has no address.');
  return job.voiceDurationMs !== undefined
    ? `[voice:${job.voiceDurationMs}](${job.url})`
    : `[file:${job.file.name}](${job.url})`;
}

/** Connection and session interruptions are resumed; permission and allowance refusals are not. */
export function retryableUploadError(error: unknown): boolean {
  const candidate = error as { name?: string; message?: string; status?: number } | null;
  if (!candidate) return false;
  if (candidate.name === 'AbortError') return false;
  if (candidate.name === 'ConnectionLost' || candidate.name === 'TypeError' || candidate.name === 'NetworkError') return true;
  if (typeof candidate.status === 'number' && candidate.status >= 500) return true;
  return /connection|network|fetch|timeout|timed out|offline|signed out|session|expired|temporar|503|502|500/i.test(candidate.message || '');
}

/** Delivers an uploaded attachment once, including when the app closed just after inserting it. */
export async function deliverChatUpload(job: PendingUpload): Promise<void> {
  if (!job.conversationId || !job.url) throw new Error('This chat upload is incomplete.');
  const content = attachmentContent(job);
  const insertOnce = async (): Promise<boolean> => {
    const { data: existing, error: lookupError } = await supabase
      .from('messages')
      .select('id')
      .eq('conversation_id', job.conversationId)
      .eq('sender_id', job.userId)
      .eq('content', content)
      .gte('created_at', new Date(job.createdAt).toISOString())
      .limit(1);
    if (lookupError) throw lookupError;
    if (existing && existing.length > 0) return false;

    const { error } = await supabase.from('messages').insert({
      conversation_id: job.conversationId,
      sender_id: job.userId,
      content,
    });
    if (error) throw error;
    return true;
  };
  // Two tabs can restore the same outbox. Serialize the check and insert where the browser
  // offers Web Locks; the stable message content remains the duplicate check on older ones.
  const inserted = navigator.locks?.request
    ? await navigator.locks.request(`auradesk-chat-upload-${job.id}`, insertOnce)
    : await insertOnce();
  if (!inserted) return;

  // Notifications are best-effort and never hold up the message itself.
  try {
    const { data: members } = await supabase
      .from('conversation_members')
      .select('user_id')
      .eq('conversation_id', job.conversationId)
      .neq('user_id', job.userId);
    if (members && members.length > 0) {
      const { data: profile } = await supabase.from('profiles').select('full_name, email').eq('id', job.userId).maybeSingle();
      const senderName = profile?.full_name || profile?.email || 'Someone';
      void supabase.functions.invoke('send-push-notification', {
        body: {
          userIds: members.map((member) => member.user_id),
          title: senderName,
          body: job.voiceDurationMs !== undefined ? 'Voice message' : job.file.name,
          data: { type: 'message', conversationId: job.conversationId },
        },
      }).catch(() => { /* the message is already delivered */ });
    }
  } catch { /* notification only */ }
}

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') return reject(new Error('This browser cannot save uploads for later.'));
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains(STORE)) request.result.createObjectStore(STORE, { keyPath: 'id' });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error('Could not open the upload queue.'));
    request.onblocked = () => reject(new Error('The upload queue is open in another app version.'));
  });
}

async function withStore<T>(mode: IDBTransactionMode, work: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await openDatabase();
  try {
    return await new Promise<T>((resolve, reject) => {
      const transaction = db.transaction(STORE, mode);
      const request = work(transaction.objectStore(STORE));
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error || new Error('Could not save the upload queue.'));
      transaction.onabort = () => reject(transaction.error || new Error('Could not save the upload queue.'));
    });
  } finally {
    db.close();
  }
}

export async function savePendingUpload(job: PendingUpload): Promise<void> {
  // Progress is intentionally not written for every network reading.
  await withStore('readwrite', (store) => store.put({ ...job, sentBytes: 0 }));
}

export async function loadPendingUploads(userId: string): Promise<PendingUpload[]> {
  const jobs = await withStore('readonly', (store) => store.getAll() as IDBRequest<PendingUpload[]>);
  return jobs.filter((job) => job.userId === userId).map(recoveredUpload);
}

export async function deletePendingUpload(id: string): Promise<void> {
  await withStore('readwrite', (store) => store.delete(id) as IDBRequest<undefined>);
}
