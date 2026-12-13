import { useCallback, useMemo, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { toast } from '@/hooks/use-toast';
import { displayFileName, uploadProblem } from '@/lib/fileNames';
import { speedMeter, transferNote, transferPercent } from '@/lib/upload';
import { downloadParts, manifestPath, parsePartsFolder, removeParts, saveBlob } from '@/lib/fileParts';
import { summarizeUploads } from '@/lib/uploadQueue';
import { useUploadQueue } from '@/contexts/UploadQueueContext';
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
  failed: number;
  waiting: number;
}

export const useFiles = () => {
  const { user } = useAuth();
  const userId = user?.id;
  const queryClient = useQueryClient();
  const { jobs: queueJobs, enqueueFiles, cancelUploads, retryUploads } = useUploadQueue();
  const queuedUploads = useMemo(() => queueJobs.filter((job) => job.destination === 'files'), [queueJobs]);
  const uploadMeter = useRef(speedMeter());
  const upload: UploadState | null = useMemo(() => {
    if (queuedUploads.length === 0) {
      uploadMeter.current = speedMeter();
      return null;
    }
    const summary = summarizeUploads(queuedUploads);
    return {
      name: queuedUploads.length === 1 ? queuedUploads[0].file.name : `${queuedUploads.length} files`,
      done: queuedUploads.filter((job) => job.phase === 'uploaded').length,
      total: summary.count,
      percent: summary.percent,
      failed: summary.failed,
      waiting: summary.waiting,
      note: summary.failed > 0
        ? 'Some files need attention. Retry or cancel them.'
        : summary.waiting > 0 || navigator.onLine === false
          ? 'Paused — resumes automatically when the app and connection are available.'
          : transferNote(summary.sentBytes, summary.totalBytes, uploadMeter.current(summary.sentBytes, Date.now())),
    };
  }, [queuedUploads]);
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

  /** Checks allowance, then hands the original files to the durable app-wide queue. */
  const uploadFiles = async (picked: File[]) => {
    if (!userId || picked.length === 0 || upload) return;
    let usage: StorageUsage;
    try {
      usage = usageQuery.data ?? (await fetchStorageUsage());
    } catch {
      toast({ title: 'Upload failed', description: 'Could not check your free space. Try again.', variant: 'destructive' });
      return;
    }
    const failed: string[] = [];
    // Files already waiting here also need room; the backend remains the final authority.
    let used = usage.usedBytes + queuedUploads.reduce((sum, job) => sum + job.file.size, 0);
    const fitting = picked.filter((file) => {
      const problem = uploadProblem(file.size, used, usage.limitBytes);
      if (problem) failed.push(`${file.name}: ${problem}`);
      else used += file.size;
      return !problem;
    });

    if (fitting.length > 0) await enqueueFiles(fitting);
    if (failed.length > 0) {
      toast({
        title: fitting.length > 0 ? 'Some files were not added' : 'Upload failed',
        description: failed.slice(0, 3).join('\n') + (failed.length > 3 ? `\n…and ${failed.length - 3} more` : ''),
        variant: 'destructive',
      });
    }
  };

  const queuedIds = useMemo(() => queuedUploads.map((job) => job.id), [queuedUploads]);
  const cancelUpload = useCallback(() => cancelUploads(queuedIds), [queuedIds, cancelUploads]);
  const retryUpload = useCallback(() => retryUploads(queuedIds), [queuedIds, retryUploads]);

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
    retryUpload,
    download,
    cancelDownload: () => downloadAbortRef.current?.abort(),
    fileLink,
    fileBlob,
    downloadFile,
    deleteFile,
    refetch: refresh,
  };
};
