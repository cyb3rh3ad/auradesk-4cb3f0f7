import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { App as CapacitorApp } from '@capacitor/app';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { storedFileName } from '@/lib/fileNames';
import { isPartsPath, manifestPath, packFrom, partsFolderName, PARTS_SUFFIX, removeParts, sampleRatio, sessionToken, shouldSplit, uploadInParts } from '@/lib/fileParts';
import { PARALLEL_UPLOADS, retryDelayMs, runPool, uploadToStorage } from '@/lib/upload';
import {
  deletePendingUpload,
  deliverChatUpload,
  loadPendingUploads,
  retryableUploadError,
  savePendingUpload,
  type PendingUpload,
} from '@/lib/uploadQueue';
import { storageUsageKey } from '@/hooks/useStorage';

interface UploadQueueValue {
  jobs: PendingUpload[];
  enqueueChat: (conversationId: string, files: File[], voiceDurationMs?: number) => Promise<void>;
  enqueueFiles: (files: File[]) => Promise<void>;
  cancelUploads: (ids: string[]) => Promise<void>;
  retryUploads: (ids: string[]) => Promise<void>;
}

const UploadQueueContext = createContext<UploadQueueValue | undefined>(undefined);

const newId = () => typeof crypto.randomUUID === 'function'
  ? crypto.randomUUID()
  : `${Date.now()}-${Math.random().toString(36).slice(2)}`;

const errorText = (error: unknown) => (error as { message?: string })?.message || 'Upload failed';

/** Runs for the whole signed-in app, not just while the chat or Files screen is open. */
export const UploadQueueProvider = ({ children }: { children: ReactNode }) => {
  const { user } = useAuth();
  const userId = user?.id;
  const queryClient = useQueryClient();
  const [jobs, setJobs] = useState<PendingUpload[]>([]);
  const jobsRef = useRef(new Map<string, PendingUpload>());
  const [readyUser, setReadyUser] = useState<string | null>(null);
  const [retryClock, setRetryClock] = useState(Date.now());
  const readyPromise = useRef<Promise<void>>(Promise.resolve());
  const working = useRef(false);
  const controllers = useRef(new Map<string, AbortController>());
  const cancelled = useRef(new Set<string>());

  const commit = useCallback(() => {
    const ordered = [...jobsRef.current.values()].sort((a, b) => a.createdAt - b.createdAt || a.position - b.position);
    setJobs(ordered);
  }, []);

  const update = useCallback((id: string, patch: Partial<PendingUpload>, persist = true, fallback?: PendingUpload) => {
    const current = jobsRef.current.get(id);
    if (current) {
      if (cancelled.current.has(id)) return;
      const next = { ...current, ...patch };
      jobsRef.current.set(id, next);
      commit();
      if (persist) void savePendingUpload(next).catch(() => { /* initial enqueue reports durability failures */ });
    } else if (fallback && persist) {
      void savePendingUpload({ ...fallback, ...patch, sentBytes: 0 }).catch(() => {});
    }
  }, [commit]);

  const remove = useCallback(async (id: string) => {
    jobsRef.current.delete(id);
    commit();
    await deletePendingUpload(id).catch(() => {});
  }, [commit]);

  const cleanup = useCallback(async (job: PendingUpload) => {
    const path = job.finalPath || job.path;
    try {
      if (job.parts || isPartsPath(path)) {
        await removeParts(job.bucket, path.endsWith('/manifest.json') ? path.slice(0, -'/manifest.json'.length) : path);
      } else {
        await supabase.storage.from(job.bucket).remove([path]);
      }
    } catch { /* cancellation is best-effort; the local job is still removed */ }
  }, []);

  const processOne = useCallback(async (job: PendingUpload): Promise<void> => {
    if (job.phase !== 'queued' || job.nextAttemptAt > Date.now() || cancelled.current.has(job.id)) return;
    const controller = new AbortController();
    controllers.current.set(job.id, controller);
    let lastShown = 0;
    const onProgress = (sentBytes: number) => {
      const now = Date.now();
      if (now - lastShown < 200 && sentBytes < job.file.size) return;
      lastShown = now;
      update(job.id, { sentBytes }, false, job);
    };

    try {
      let finalPath = job.finalPath || job.path;
      const from = packFrom(job.file);
      const ratio = job.file.size >= from ? await sampleRatio(job.file) : null;
      const split = shouldSplit(job.file.size, ratio, from);
      if (split) {
        const folder = job.partsFolder || `${job.path}${PARTS_SUFFIX}`;
        finalPath = manifestPath(folder);
        update(job.id, { parts: true, finalPath }, true, job);
        finalPath = await uploadInParts({
          bucket: job.bucket,
          folder,
          file: job.file,
          compress: ratio !== null,
          signal: controller.signal,
          onProgress,
          resumeExisting: true,
          preserveOnFailure: true,
        });
      } else {
        update(job.id, { parts: false, finalPath }, true, job);
        await uploadToStorage({
          bucket: job.bucket,
          path: finalPath,
          file: job.file,
          signal: controller.signal,
          getToken: sessionToken,
          onProgress,
          mayAlreadyExist: true,
        });
      }
      const url = job.destination === 'chat'
        ? supabase.storage.from(job.bucket).getPublicUrl(finalPath).data.publicUrl
        : undefined;
      update(job.id, {
        phase: 'uploaded',
        finalPath,
        url,
        sentBytes: job.file.size,
        nextAttemptAt: 0,
        error: undefined,
      }, true, job);
    } catch (error) {
      if (cancelled.current.has(job.id)) {
        const latest = jobsRef.current.get(job.id) || job;
        await remove(job.id);
        await cleanup(latest);
        cancelled.current.delete(job.id);
      } else if ((error as { name?: string })?.name === 'AbortError') {
        // Closing or backgrounding the app pauses the job; it must remain durable.
        update(job.id, { phase: 'queued', sentBytes: 0, nextAttemptAt: 0, error: undefined }, true, job);
      } else if (retryableUploadError(error)) {
        const attemptAt = Date.now() + retryDelayMs(1);
        update(job.id, { phase: 'queued', sentBytes: 0, nextAttemptAt: attemptAt, error: errorText(error) }, true, job);
      } else {
        console.error('Queued upload failed:', error);
        update(job.id, { phase: 'failed', error: errorText(error), errorShown: false }, true, job);
      }
    } finally {
      controllers.current.delete(job.id);
    }
  }, [cleanup, remove, update]);

  const processGroups = useCallback(async (due: PendingUpload[]) => {
    const groupIds = [...new Set(due.map((job) => job.groupId))];
    for (const groupId of groupIds) {
      const group = [...jobsRef.current.values()]
        .filter((job) => job.groupId === groupId)
        .sort((a, b) => a.position - b.position);
      if (group.length === 0) continue;
      const destination = group[0].destination;

      await runPool(group, PARALLEL_UPLOADS, async (job) => {
        if (job.phase === 'queued' && job.nextAttemptAt <= Date.now()) await processOne(job);
      });

      let current = [...jobsRef.current.values()].filter((job) => job.groupId === groupId).sort((a, b) => a.position - b.position);
      if (destination === 'chat') {
        // Deliver the finished prefix in picked order; a waiting file blocks only files after it.
        for (const job of current) {
          if (job.phase === 'failed') continue;
          if (job.phase === 'queued' || job.nextAttemptAt > Date.now()) break;
          try {
            await deliverChatUpload(job);
            await remove(job.id);
          } catch (error) {
            if (retryableUploadError(error)) {
              update(job.id, { nextAttemptAt: Date.now() + retryDelayMs(1), error: errorText(error) }, true, job);
            } else {
              console.error('Chat attachment delivery failed:', error);
              update(job.id, { phase: 'failed', error: errorText(error), errorShown: false }, true, job);
            }
            break;
          }
        }
      } else {
        const completedNames: string[] = [];
        for (const job of current) {
          if (job.phase !== 'uploaded') continue;
          await remove(job.id);
          completedNames.push(job.file.name);
        }
        if (completedNames.length > 0) {
          void queryClient.invalidateQueries({ queryKey: ['files', group[0].userId] });
          void queryClient.invalidateQueries({ queryKey: storageUsageKey(group[0].userId) });
          toast.success(completedNames.length === 1 ? 'File uploaded' : `${completedNames.length} files uploaded`, {
            description: completedNames.length === 1 ? completedNames[0] : undefined,
          });
        }
      }

      current = [...jobsRef.current.values()].filter((job) => job.groupId === groupId);
      const unreported = current.filter((job) => job.phase === 'failed' && !job.errorShown);
      if (unreported.length > 0) {
        toast.error(unreported.length === 1 ? 'Upload needs attention' : `${unreported.length} uploads need attention`, {
          description: `${unreported[0].file.name}: ${unreported[0].error || 'Upload failed'}. Use Retry when ready.`,
        });
        for (const job of unreported) update(job.id, { errorShown: true }, true, job);
      }
    }
  }, [processOne, queryClient, remove, update]);

  // Restore this account's durable outbox. A powered-off phone cannot upload; this is what
  // makes the same jobs continue when the device and app become available again.
  useEffect(() => {
    setReadyUser(null);
    if (!userId) {
      jobsRef.current.clear();
      commit();
      return;
    }
    const promise = (async () => {
      try {
        const restored = await loadPendingUploads(userId);
        jobsRef.current = new Map(restored.map((job) => [job.id, job]));
        commit();
        const resumable = restored.filter((job) => job.phase !== 'failed').length;
        if (resumable > 0) toast.info(resumable === 1 ? 'Resuming 1 interrupted upload' : `Resuming ${resumable} interrupted uploads`);
      } catch {
        jobsRef.current.clear();
        commit();
      } finally {
        if (userId) setReadyUser(userId);
      }
    })();
    readyPromise.current = promise;
    const activeControllers = controllers.current;
    return () => {
      for (const controller of activeControllers.values()) controller.abort();
      activeControllers.clear();
    };
  }, [userId, commit]);

  // Process due jobs, then wake at the next retry. Network requests continue while the OS
  // allows the app to run; foreground/online events immediately resume anything suspended.
  useEffect(() => {
    if (!userId || readyUser !== userId || working.current) return;
    const now = Date.now();
    const groups = new Map<string, PendingUpload[]>();
    for (const job of jobs) {
      const group = groups.get(job.groupId) || [];
      group.push(job);
      groups.set(job.groupId, group);
    }
    const due: PendingUpload[] = [];
    for (const group of groups.values()) {
      if (group[0].destination === 'files') {
        due.push(...group.filter((job) => job.phase === 'queued' && job.nextAttemptAt <= now));
      } else {
        // Only the first unfinished chat item is actionable; later ones must keep their order.
        const next = group.filter((job) => job.phase !== 'failed').sort((a, b) => a.position - b.position)[0];
        if (next && next.nextAttemptAt <= now) due.push(next);
      }
    }
    if (due.length > 0) {
      working.current = true;
      void processGroups(due).finally(() => {
        working.current = false;
        setRetryClock(Date.now());
        commit();
      });
      return;
    }
    const next = jobs.filter((job) => job.phase !== 'failed' && job.nextAttemptAt > now).reduce(
      (earliest, job) => Math.min(earliest, job.nextAttemptAt),
      Infinity,
    );
    if (Number.isFinite(next)) {
      const timer = window.setTimeout(() => setRetryClock(Date.now()), Math.max(50, next - now + 20));
      return () => window.clearTimeout(timer);
    }
  }, [jobs, userId, readyUser, retryClock, processGroups, commit]);

  useEffect(() => {
    const wake = () => setRetryClock(Date.now());
    window.addEventListener('online', wake);
    document.addEventListener('visibilitychange', wake);
    const listener = CapacitorApp.addListener('appStateChange', ({ isActive }) => { if (isActive) wake(); });
    return () => {
      window.removeEventListener('online', wake);
      document.removeEventListener('visibilitychange', wake);
      void listener.then((handle) => handle.remove()).catch(() => {});
    };
  }, []);

  const makeDurable = useCallback(async (added: PendingUpload[]) => {
    try {
      if (navigator.storage?.persist) void navigator.storage.persist().catch(() => false);
      await Promise.all(added.map((job) => savePendingUpload(job)));
    } catch {
      toast.error('This device could not save the upload for later', {
        description: 'Keep AuraDesk open until these files finish sending.',
      });
    }
  }, []);

  const enqueueChat = useCallback(async (conversationId: string, files: File[], voiceDurationMs?: number) => {
    if (!userId || files.length === 0) return;
    await readyPromise.current;
    const groupId = newId();
    const createdAt = Date.now();
    const added = files.map((file, position) => {
      const id = newId();
      const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_');
      return {
        id,
        groupId,
        userId,
        destination: 'chat' as const,
        bucket: 'chat-files' as const,
        path: `${conversationId}/${userId}/${createdAt}-${id}-${safeName}`,
        file,
        conversationId,
        voiceDurationMs,
        createdAt,
        position,
        phase: 'queued' as const,
        sentBytes: 0,
        nextAttemptAt: 0,
      };
    });
    for (const job of added) jobsRef.current.set(job.id, job);
    commit();
    await makeDurable(added);
    setRetryClock(Date.now());
  }, [userId, commit, makeDurable]);

  const enqueueFiles = useCallback(async (files: File[]) => {
    if (!userId || files.length === 0) return;
    await readyPromise.current;
    const groupId = newId();
    const createdAt = Date.now();
    const added = files.map((file, position): PendingUpload => {
      const stored = storedFileName(file.name, createdAt + position);
      return {
        id: newId(),
        groupId,
        userId,
        destination: 'files',
        bucket: 'user-files',
        path: `${userId}/${stored}`,
        partsFolder: `${userId}/${partsFolderName(stored, file.size)}`,
        file,
        createdAt,
        position,
        phase: 'queued',
        sentBytes: 0,
        nextAttemptAt: 0,
      };
    });
    for (const job of added) jobsRef.current.set(job.id, job);
    commit();
    await makeDurable(added);
    setRetryClock(Date.now());
  }, [userId, commit, makeDurable]);

  const cancelUploads = useCallback(async (ids: string[]) => {
    if (ids.length === 0) return;
    for (const id of ids) {
      const job = jobsRef.current.get(id);
      if (!job) continue;
      const controller = controllers.current.get(id);
      cancelled.current.add(id);
      if (controller) {
        controller.abort();
      } else {
        await remove(id);
        await cleanup(job);
        cancelled.current.delete(id);
      }
    }
    toast.info(ids.length === 1 ? 'Upload cancelled' : 'Uploads cancelled');
    commit();
  }, [cleanup, remove, commit]);

  const retryUploads = useCallback(async (ids: string[]) => {
    for (const id of ids) {
      const job = jobsRef.current.get(id);
      if (!job || job.phase !== 'failed') continue;
      update(id, { phase: 'queued', nextAttemptAt: 0, sentBytes: 0, error: undefined, errorShown: false }, true, job);
    }
    setRetryClock(Date.now());
  }, [update]);

  return (
    <UploadQueueContext.Provider value={{ jobs, enqueueChat, enqueueFiles, cancelUploads, retryUploads }}>
      {children}
    </UploadQueueContext.Provider>
  );
};

export const useUploadQueue = () => {
  const context = useContext(UploadQueueContext);
  if (!context) throw new Error('useUploadQueue must be used within UploadQueueProvider');
  return context;
};
