import { useCallback, useRef, useState } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { toast } from 'sonner';
import { PARTS_SUFFIX, packFrom, sampleRatio, sessionToken, shouldSplit, uploadInParts } from '@/lib/fileParts';
import { PARALLEL_UPLOADS, runPool, speedMeter, transferNote, transferPercent, uploadToStorage } from '@/lib/upload';

const BUCKET = 'chat-files';
let sequence = 0;

export interface ChatUploadProgress {
  /** 0–100 across every file being sent. */
  percent: number;
  /** "312 MB of 1.2 GB · 24 MB/s · 37 s left" */
  note: string;
  /** Files still on their way. */
  count: number;
}

/** Sends chat attachments exactly as picked, several at once, with real progress. */
export const useChatFileUpload = (conversationId: string | null) => {
  const { user } = useAuth();
  const [progress, setProgress] = useState<ChatUploadProgress | null>(null);
  const jobs = useRef(new Map<number, { sent: number; total: number; done: boolean }>());
  const abortRef = useRef<AbortController | null>(null);
  const meterRef = useRef(speedMeter());
  const shownAt = useRef(0);

  const publish = useCallback((force = false) => {
    const now = Date.now();
    if (!force && now - shownAt.current < 200) return;
    shownAt.current = now;
    const all = [...jobs.current.values()];
    const left = all.filter((j) => !j.done).length;
    if (left === 0) {
      jobs.current.clear();
      abortRef.current = null;
      meterRef.current = speedMeter();
      setProgress(null);
      return;
    }
    const sent = all.reduce((sum, j) => sum + j.sent, 0);
    const total = all.reduce((sum, j) => sum + j.total, 0);
    setProgress({ percent: transferPercent(sent, total), note: transferNote(sent, total, meterRef.current(sent, now)), count: left });
  }, []);

  const cancelUpload = useCallback(() => {
    abortRef.current?.abort();
  }, []);

  /**
   * Uploads the files and returns each one's stored address (null where it failed), in the
   * picked order. `onEach` fires in that same order as soon as a file and all before it are up.
   */
  const uploadFiles = async (files: File[], onEach?: (index: number, url: string) => void): Promise<(string | null)[]> => {
    if (!user || !conversationId || files.length === 0) return files.map(() => null);
    const controller = abortRef.current ?? (abortRef.current = new AbortController());
    const failed: string[] = [];
    let wasCancelled = false;

    const ids = files.map((file) => {
      const id = ++sequence;
      jobs.current.set(id, { sent: 0, total: file.size, done: false });
      return id;
    });
    publish(true);

    const results: Array<string | null | undefined> = files.map(() => undefined);
    let announced = 0;

    await runPool(files, PARALLEL_UPLOADS, async (file, i) => {
      const job = jobs.current.get(ids[i])!;
      let url: string | null = null;
      try {
        const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_');
        // Layout the access rule relies on: <conversation>/<uploader>/<file>.
        let path = `${conversationId}/${user.id}/${Date.now()}-${ids[i]}-${safeName}`;
        const onProgress = (sent: number) => {
          job.sent = sent;
          publish();
        };
        // Big files that shrink go as packed parts; everything else as the one untouched file.
        const from = packFrom(file);
        const ratio = file.size >= from ? await sampleRatio(file) : null;
        if (shouldSplit(file.size, ratio, from)) {
          path = await uploadInParts({ bucket: BUCKET, folder: path + PARTS_SUFFIX, file, compress: ratio !== null, signal: controller.signal, onProgress });
        } else {
          await uploadToStorage({ bucket: BUCKET, path, file, signal: controller.signal, getToken: sessionToken, onProgress });
        }
        url = supabase.storage.from(BUCKET).getPublicUrl(path).data.publicUrl;
        job.sent = file.size;
      } catch (error: any) {
        if (error?.name === 'AbortError') wasCancelled = true;
        else {
          console.error('Error uploading file:', error);
          failed.push(`${file.name}: ${error?.message || 'Upload failed'}`);
        }
        job.total = job.sent;
      }
      job.done = true;
      results[i] = url;
      while (announced < files.length && results[announced] !== undefined) {
        const ready = results[announced];
        if (ready) onEach?.(announced, ready);
        announced++;
      }
      publish(true);
    });

    if (wasCancelled) toast.info('Upload cancelled');
    if (failed.length > 0) {
      toast.error(failed.length === 1 ? 'Upload failed' : `${failed.length} uploads failed`, {
        description: failed.slice(0, 3).join('\n') + (failed.length > 3 ? `\n…and ${failed.length - 3} more` : ''),
      });
    }
    return results.map((r) => r ?? null);
  };

  const uploadFile = async (file: File): Promise<string | null> => (await uploadFiles([file]))[0];

  return {
    uploading: progress !== null,
    progress,
    uploadFile,
    uploadFiles,
    cancelUpload,
  };
};
