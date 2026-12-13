import { describe, expect, it } from 'vitest';
import { attachmentContent, recoveredUpload, retryableUploadError, summarizeUploads, type PendingUpload } from '@/lib/uploadQueue';

const file = new File(['original bytes'], 'Poročilo čšž.txt', { type: 'text/plain' });
const job: PendingUpload = {
  id: 'job-1',
  groupId: 'group-1',
  userId: 'user-1',
  destination: 'chat',
  bucket: 'chat-files',
  path: 'conversation/user/stable-address',
  file,
  conversationId: 'conversation',
  createdAt: 1_700_000_000_000,
  position: 0,
  phase: 'queued',
  sentBytes: 4,
  nextAttemptAt: 0,
};

describe('durable upload queue', () => {
  it('resumes an interrupted upload at the same address without asking for the file again', () => {
    const restored = recoveredUpload({ ...job, nextAttemptAt: Date.now() + 10_000 });
    expect(restored.phase).toBe('queued');
    expect(restored.path).toBe(job.path);
    expect(restored.file).toBe(file);
    expect(restored.sentBytes).toBe(0);
    expect(restored.nextAttemptAt).toBe(0);
  });

  it('keeps an uploaded file ready for chat delivery instead of uploading it again', () => {
    const restored = recoveredUpload({ ...job, phase: 'uploaded', url: 'https://files.example/stable-address', sentBytes: file.size });
    expect(restored.phase).toBe('uploaded');
    expect(restored.url).toContain('stable-address');
    expect(restored.nextAttemptAt).toBe(0);
  });

  it('leaves a refused upload for an explicit retry', () => {
    expect(recoveredUpload({ ...job, phase: 'failed', error: 'Storage is full' }).phase).toBe('failed');
  });

  it('rebuilds exactly the same file and voice messages after recovery', () => {
    expect(attachmentContent({ ...job, url: 'stored-locator' })).toBe(`[file:Poročilo čšž.txt](stored-locator)`);
    expect(attachmentContent({ ...job, voiceDurationMs: 4250, url: 'stored-locator' })).toBe('[voice:4250](stored-locator)');
  });

  it('retries interruptions but not cancellation, permission or storage refusals', () => {
    expect(retryableUploadError({ name: 'ConnectionLost' })).toBe(true);
    expect(retryableUploadError(new TypeError('fetch failed'))).toBe(true);
    expect(retryableUploadError(new Error('You are signed out. Sign in and try again.'))).toBe(true);
    expect(retryableUploadError({ name: 'AbortError' })).toBe(false);
    expect(retryableUploadError(new Error('Your storage is full, or you are not allowed to add files here.'))).toBe(false);
  });

  it('counts uploaded bytes and files that need attention', () => {
    const summary = summarizeUploads([
      { ...job, phase: 'uploaded', sentBytes: 0 },
      { ...job, id: 'job-2', phase: 'failed', sentBytes: 2, nextAttemptAt: 0 },
    ]);
    expect(summary.count).toBe(2);
    expect(summary.failed).toBe(1);
    expect(summary.totalBytes).toBe(file.size * 2);
    expect(summary.sentBytes).toBe(file.size + 2);
  });
});
