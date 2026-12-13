import { useCallback, useMemo, useRef } from 'react';
import { speedMeter, transferNote } from '@/lib/upload';
import { summarizeUploads } from '@/lib/uploadQueue';
import { useUploadQueue } from '@/contexts/UploadQueueContext';

export interface ChatUploadProgress {
  /** 0–100 across every file being sent. */
  percent: number;
  /** Progress, speed and time left, or why the queue is waiting. */
  note: string;
  /** Files still on their way or waiting to resume. */
  count: number;
  failed: number;
  waiting: number;
}

/** Chat attachments join the app-wide durable queue and their messages are delivered by it. */
export const useChatFileUpload = (conversationId: string | null) => {
  const { jobs, enqueueChat, cancelUploads, retryUploads } = useUploadQueue();
  const meterRef = useRef(speedMeter());
  const relevant = useMemo(
    () => jobs.filter((job) => job.destination === 'chat' && job.conversationId === conversationId),
    [jobs, conversationId],
  );
  const ids = useMemo(() => relevant.map((job) => job.id), [relevant]);
  const summary = summarizeUploads(relevant);
  const progress: ChatUploadProgress | null = relevant.length === 0 ? null : {
    percent: summary.percent,
    count: summary.count,
    failed: summary.failed,
    waiting: summary.waiting,
    note: summary.failed > 0
      ? 'Some files need attention. Retry or cancel them.'
      : summary.waiting > 0 || navigator.onLine === false
        ? 'Paused — resumes automatically when the app and connection are available.'
        : transferNote(summary.sentBytes, summary.totalBytes, meterRef.current(summary.sentBytes, Date.now())),
  };

  const uploadFiles = useCallback(async (files: File[]) => {
    if (conversationId) await enqueueChat(conversationId, files);
  }, [conversationId, enqueueChat]);

  const uploadFile = useCallback(async (file: File, voiceDurationMs?: number) => {
    if (conversationId) await enqueueChat(conversationId, [file], voiceDurationMs);
  }, [conversationId, enqueueChat]);

  const cancelUpload = useCallback(() => cancelUploads(ids), [ids, cancelUploads]);
  const retryUpload = useCallback(() => retryUploads(ids), [ids, retryUploads]);

  return {
    uploading: relevant.length > 0,
    progress,
    uploadFile,
    uploadFiles,
    cancelUpload,
    retryUpload,
  };
};
