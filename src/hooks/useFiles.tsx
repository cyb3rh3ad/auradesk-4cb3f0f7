import { useCallback, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { SUPABASE_URL, SUPABASE_ANON_KEY } from '@/lib/supabase-config';
import { useAuth } from '@/contexts/AuthContext';
import { toast } from '@/hooks/use-toast';
import { displayFileName, storedFileName, uploadProblem, STORAGE_LIMIT_GB } from '@/lib/fileNames';

const BUCKET = 'user-files';
const GB = 1024 * 1024 * 1024;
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
}

export interface StorageUsage {
  usedBytes: number;
  limitBytes: number;
}

export interface UploadState {
  name: string;
  index: number;
  total: number;
  /** 0–100 for the current file. */
  percent: number;
}

function saveBlob(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}

function uploadMessage(status: number, body: string): string {
  let message = '';
  try { message = JSON.parse(body)?.message || JSON.parse(body)?.error || ''; } catch { /* not JSON */ }
  if (status === 413 || /maximum allowed size|too large/i.test(message)) return 'This file is too large.';
  if (/row-level security|unauthorized/i.test(message)) return 'Your storage is full, or you are signed out.';
  return message || 'The upload failed. Check your connection and try again.';
}

export const useFiles = () => {
  const { user } = useAuth();
  const userId = user?.id;
  const queryClient = useQueryClient();
  const [upload, setUpload] = useState<UploadState | null>(null);
  const xhrRef = useRef<XMLHttpRequest | null>(null);
  const cancelledRef = useRef(false);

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
          if (!f.id) continue; // folders and placeholders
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

  const usageQuery = useQuery({
    queryKey: ['storage-usage', userId],
    enabled: !!userId,
    queryFn: async (): Promise<StorageUsage> => {
      const [{ data: used, error }, { data: sub }] = await Promise.all([
        supabase.rpc('refresh_my_storage_usage'),
        supabase.from('user_subscriptions').select('plan').eq('user_id', userId!).maybeSingle(),
      ]);
      if (error) throw error;
      const limitGB = STORAGE_LIMIT_GB[sub?.plan || 'free'] ?? STORAGE_LIMIT_GB.free;
      return { usedBytes: Number(used) || 0, limitBytes: limitGB * GB };
    },
  });

  const refresh = useCallback(async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['files', userId] }),
      queryClient.invalidateQueries({ queryKey: ['storage-usage', userId] }),
    ]);
  }, [queryClient, userId]);

  const sendFile = (file: File, path: string, token: string, onPercent: (p: number) => void) =>
    new Promise<void>((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhrRef.current = xhr;
      xhr.upload.onprogress = (e) => { if (e.lengthComputable) onPercent(Math.round((e.loaded / e.total) * 100)); };
      xhr.onload = () => (xhr.status >= 200 && xhr.status < 300 ? resolve() : reject(new Error(uploadMessage(xhr.status, xhr.responseText))));
      xhr.onerror = () => reject(new Error('The connection was lost during the upload.'));
      xhr.onabort = () => reject(new DOMException('Upload cancelled', 'AbortError'));
      xhr.open('POST', `${SUPABASE_URL}/storage/v1/object/${BUCKET}/${path.split('/').map(encodeURIComponent).join('/')}`);
      xhr.setRequestHeader('Authorization', `Bearer ${token}`);
      xhr.setRequestHeader('apikey', SUPABASE_ANON_KEY);
      xhr.setRequestHeader('x-upsert', 'false');
      xhr.setRequestHeader('cache-control', 'max-age=3600');
      xhr.setRequestHeader('Content-Type', file.type || 'application/octet-stream');
      xhr.send(file);
    });

  /** Uploads the files one after another and reports once at the end. */
  const uploadFiles = async (picked: File[]) => {
    if (!userId || picked.length === 0 || upload) return;
    cancelledRef.current = false;
    const usage = usageQuery.data ?? { usedBytes: 0, limitBytes: STORAGE_LIMIT_GB.free * GB };
    let used = usage.usedBytes;
    let done = 0;
    const failed: string[] = [];

    for (let i = 0; i < picked.length && !cancelledRef.current; i++) {
      const file = picked[i];
      const problem = uploadProblem(file.size, used, usage.limitBytes);
      if (problem) { failed.push(`${file.name}: ${problem}`); continue; }
      setUpload({ name: file.name, index: i + 1, total: picked.length, percent: 0 });
      try {
        // A fresh sign-in token per file: a long upload can outlive the previous one.
        const { data } = await supabase.auth.getSession();
        const token = data.session?.access_token;
        if (!token) throw new Error('You are signed out. Sign in and try again.');
        const path = `${userId}/${storedFileName(file.name, Date.now())}`;
        await sendFile(file, path, token, (percent) => setUpload((u) => (u ? { ...u, percent } : u)));
        used += file.size;
        done++;
      } catch (error: any) {
        if (error?.name === 'AbortError') break;
        console.error('Error uploading file:', error);
        failed.push(`${file.name}: ${error?.message || 'Upload failed'}`);
      }
    }

    xhrRef.current = null;
    setUpload(null);
    await refresh();

    if (failed.length > 0) {
      toast({
        title: done > 0 ? `${done} of ${picked.length} files uploaded` : picked.length === 1 ? 'Upload failed' : 'Uploads failed',
        description: failed.slice(0, 3).join('\n') + (failed.length > 3 ? `\n…and ${failed.length - 3} more` : ''),
        variant: 'destructive',
      });
    } else if (cancelledRef.current) {
      toast({ title: 'Upload cancelled', description: done > 0 ? `${done} file${done === 1 ? '' : 's'} uploaded before that.` : undefined });
    } else if (done > 0) {
      toast({ title: done === 1 ? 'File uploaded' : `${done} files uploaded`, description: done === 1 ? picked[0].name : undefined });
    }
  };

  const cancelUpload = () => {
    cancelledRef.current = true;
    xhrRef.current?.abort();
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
      console.error('Error downloading file:', error);
      toast({ title: 'Could not download the file', description: 'Please try again.', variant: 'destructive' });
    }
  };

  const deleteFile = async (file: FileItem) => {
    try {
      const { data, error } = await supabase.storage.from(BUCKET).remove([file.path]);
      if (error) throw error;
      if (!data || data.length === 0) throw new Error('Nothing was removed');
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
    fileLink,
    fileBlob,
    downloadFile,
    deleteFile,
    refetch: refresh,
  };
};
