import { useCallback, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { toast } from '@/hooks/use-toast';
import { displayFileName, storedFileName, uploadProblem } from '@/lib/fileNames';
import { PARALLEL_UPLOADS, runPool, speedMeter, transferNote, transferPercent, uploadToStorage } from '@/lib/upload';
import { packFrom, downloadParts, manifestPath, parsePartsFolder, partsFolderName, removeParts, sampleRatio, saveBlob, sessionToken, shouldSplit, uploadInParts } from '@/lib/fileParts';
import { fetchStorageUsage, storageUsageKey, useStorageUsage, type StorageUsage } from '@/hooks/useStorage';

export type { StorageUsage };

const BUCKET = 'user-files';
/** Above this size a download streams straight to disk instead of through memory. */
const DIRECT_DOWNLOAD_BYTES = 100 * 1024 * 1024;

export interface FileItem {
  id: string;
  /** Address in storage. */
  path: string;
  /** Name shown to the user and used when saving. */
  name: string;
  size: number;
  created_at: string;
  /** Stored as packed parts (a massive file): it downloads, but cannot be previewed. */
  parts?: boolean;
}

export interface DownloadState {
  name: string;
  percent: number;
  note: string;
}

export interface UploadState {
  /** The file's name, or "5 files". */
  name: string;
  /** Files finished so far. */
  done: number;
  total: number;
  /** 0–100 across all the files. */
  percent: number;
  /** "312 MB of 1.2 GB · 24 MB/s · 37 s left" */
  note: string;
}

export const useFiles = () => {
  const { user } = useAuth();
  const userId = user?.id;
  const queryClient = useQueryClient();
  const [upload, setUpload] = useState<UploadState | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const [download, setDownload] = useState<DownloadState | null>(null);
  const downloadAbortRef = useRef<AbortController | null>(null);

  const filesQuery = useQuery({
    queryKey: ['files', userId],
    enabled: !!userId,
    queryFn: async (): Promise<FileItem[]> => {
      const all: FileItem[] = [];
      for (let offset = 0; ; offset += 1000) {
        const { data, error } = await supabase.storage.from(BUCKET).list(userId!, {
          limit: 1000,
          offset,
          sortBy: { column: 'created_at', order: 'desc' },
        });
        if (error) throw error;
        for (const f of data || []) {
          if (!f.id) {
            // A folder: a massive file stored in parts, or something that is not a file.
            const whole = parsePartsFolder(f.name);
            if (whole) {
              all.push({
                id: `parts:${f.name}`,
                path: `${userId}/${f.name}`,
                name: displayFileName(whole.stored),
                size: whole.size,
                created_at: new Date(whole.createdMs).toISOString(),
                parts: true,
              });
            }
            continue;
          }
          all.push({
            id: f.id,
            path: `${userId}/${f.name}`,
            name: displayFileName(f.name),
            size: Number(f.metadata?.size) || 0,
            created_at: f.created_at,
          });
        }
        if (!data || data.length < 1000) break;
      }
      return all;
    },
  });

  const usageQuery = useStorageUsage(userId);

  const refresh = useCallback(async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['files', userId] }),
      queryClient.invalidateQueries({ queryKey: storageUsageKey(userId) }),
    ]);
  }, [queryClient, userId]);

  /** Uploads the files as they are, a few at a time, and reports once at the end. */
  const uploadFiles = async (picked: File[]) => {
    if (!userId || picked.length === 0 || upload) return;
    const controller = new AbortController();
    abortRef.current = controller;
    // The same numbers the upload rule uses; read them now if the page has not yet.
    let usage: StorageUsage;
    try {
      usage = usageQuery.data ?? (await fetchStorageUsage());
    } catch {
      toast({ title: 'Upload failed', description: 'Could not check your free space. Try again.', variant: 'destructive' });
      return;
    }
    const failed: string[] = [];
    let used = usage.usedBytes;
    const fitting = picked.filter((file) => {
      const problem = uploadProblem(file.size, used, usage.limitBytes);
      if (problem) failed.push(`${file.name}: ${problem}`);
      else used += file.size;
      return !problem;
    });

    const sent = fitting.map(() => 0);
    let total = fitting.reduce((sum, f) => sum + f.size, 0);
    let done = 0;
    let shownAt = 0;
    const meter = speedMeter();
    const name = fitting.length === 1 ? fitting[0].name : `${fitting.length} files`;
    const show = (force = false) => {
      const now = Date.now();
      if (!force && now - shownAt < 200) return;
      shownAt = now;
      const bytes = sent.reduce((sum, b) => sum + b, 0);
      setUpload({ name, done, total: fitting.length, percent: transferPercent(bytes, total), note: transferNote(bytes, total, meter(bytes, now)) });
    };
    if (fitting.length > 0) show(true);

    await runPool(fitting, PARALLEL_UPLOADS, async (file, i) => {
      if (controller.signal.aborted) return;
      try {
        const stored = storedFileName(file.name, Date.now() + i);
        const onProgress = (bytes: number) => { sent[i] = bytes; show(); };
        // Big files that shrink go as packed parts; everything else as the one untouched file.
        const from = packFrom(file);
        const ratio = file.size >= from ? await sampleRatio(file) : null;
        if (shouldSplit(file.size, ratio, from)) {
          await uploadInParts({ bucket: BUCKET, folder: `${userId}/${partsFolderName(stored, file.size)}`, file, compress: ratio !== null, signal: controller.signal, onProgress });
        } else {
          await uploadToStorage({ bucket: BUCKET, path: `${userId}/${stored}`, file, signal: controller.signal, getToken: sessionToken, onProgress });
        }
        sent[i] = file.size;
        done++;
      } catch (error: any) {
        total -= file.size - sent[i];
        if (error?.name !== 'AbortError') {
          console.error('Error uploading file:', error);
          failed.push(`${file.name}: ${error?.message || 'Upload failed'}`);
        }
      }
      show(true);
    });

    const wasCancelled = controller.signal.aborted;
    abortRef.current = null;
    setUpload(null);
    await refresh();

    if (failed.length > 0) {
      toast({
        title: done > 0 ? `${done} of ${picked.length} files uploaded` : picked.length === 1 ? 'Upload failed' : 'Uploads failed',
        description: failed.slice(0, 3).join('\n') + (failed.length > 3 ? `\n…and ${failed.length - 3} more` : ''),
        variant: 'destructive',
      });
    } else if (wasCancelled) {
      toast({ title: 'Upload cancelled', description: done > 0 ? `${done} file${done === 1 ? '' : 's'} uploaded before that.` : undefined });
    } else if (done > 0) {
      toast({ title: done === 1 ? 'File uploaded' : `${done} files uploaded`, description: done === 1 ? picked[0].name : undefined });
    }
  };

  const cancelUpload = () => {
    abortRef.current?.abort();
  };

  /** A short-lived link to open a file in the page. */
  const fileLink = async (file: FileItem, seconds = 3600): Promise<string | null> => {
    const { data, error } = await supabase.storage.from(BUCKET).createSignedUrl(file.path, seconds);
    return error ? null : data?.signedUrl ?? null;
  };

  const fileBlob = async (file: FileItem): Promise<Blob> => {
    const { data, error } = await supabase.storage.from(BUCKET).download(file.path);
    if (error || !data) throw error || new Error('Download failed');
    return data;
  };

  const downloadFile = async (file: FileItem) => {
    try {
      if (file.parts) {
        if (download) return;
        const controller = new AbortController();
        downloadAbortRef.current = controller;
        const meter = speedMeter();
        let shownAt = 0;
        setDownload({ name: file.name, percent: 0, note: transferNote(0, file.size, 0) });
        try {
          await downloadParts({
            bucket: BUCKET,
            manifest: manifestPath(file.path),
            name: file.name,
            signal: controller.signal,
            onProgress: (received, total) => {
              const now = Date.now();
              if (now - shownAt < 200 && received < total) return;
              shownAt = now;
              setDownload({ name: file.name, percent: transferPercent(received, total), note: transferNote(received, total, meter(received, now)) });
            },
          });
        } finally {
          downloadAbortRef.current = null;
          setDownload(null);
        }
        return;
      }
      if (file.size > DIRECT_DOWNLOAD_BYTES) {
        const { data, error } = await supabase.storage.from(BUCKET).createSignedUrl(file.path, 300, { download: file.name });
        if (error || !data?.signedUrl) throw error || new Error('No link');
        const a = document.createElement('a');
        a.href = data.signedUrl;
        a.rel = 'noopener';
        document.body.appendChild(a);
        a.click();
        a.remove();
        return;
      }
      saveBlob(await fileBlob(file), file.name);
    } catch (error: any) {
      if (error?.name === 'AbortError') return;
      console.error('Error downloading file:', error);
      toast({ title: 'Could not download the file', description: file.parts && error?.message ? error.message : 'Please try again.', variant: 'destructive' });
    }
  };

  const deleteFile = async (file: FileItem) => {
    try {
      if (file.parts) {
        await removeParts(BUCKET, file.path);
      } else {
        const { data, error } = await supabase.storage.from(BUCKET).remove([file.path]);
        if (error) throw error;
        if (!data || data.length === 0) throw new Error('Nothing was removed');
      }
      queryClient.setQueryData<FileItem[]>(['files', userId], (old) => old?.filter((f) => f.id !== file.id));
      toast({ title: 'File deleted', description: file.name });
    } catch (error: any) {
      console.error('Error deleting file:', error);
      toast({ title: 'Could not delete the file', description: 'Please try again.', variant: 'destructive' });
    } finally {
      await refresh();
    }
  };

  return {
    files: filesQuery.data ?? [],
    loading: filesQuery.isLoading,
    loadFailed: filesQuery.isError,
    storageUsage: usageQuery.data ?? null,
    upload,
    uploadFiles,
    cancelUpload,
    download,
    cancelDownload: () => downloadAbortRef.current?.abort(),
    fileLink,
    fileBlob,
    downloadFile,
    deleteFile,
    refetch: refresh,
  };
};
