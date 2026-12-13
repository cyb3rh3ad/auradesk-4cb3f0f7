import { useRef, useState } from 'react';
import { Download, Loader2, Play, type LucideIcon } from 'lucide-react';
import { toast } from 'sonner';
import { chatFilePath } from '@/lib/chatFilePath';
import { chatFileDownloadUrl } from '@/lib/chatFiles';
import { downloadParts } from '@/lib/fileParts';
import { speedMeter, transferNote, transferPercent } from '@/lib/upload';
import { cn } from '@/lib/utils';
import { useChatFileUrl } from '@/hooks/useChatFileUrl';
import { ChatMediaViewer } from './ChatMediaViewer';

/** Saves one chat file to this device; the file itself stays in the chat. */
export const ChatDownloadButton = ({ url, name }: { url: string; name: string }) => {
  const [busy, setBusy] = useState(false);
  const save = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const link = await chatFileDownloadUrl(url, name);
      if (!link) throw new Error('No link');
      const a = document.createElement('a');
      a.href = link;
      a.download = name;
      a.rel = 'noopener';
      document.body.appendChild(a);
      a.click();
      a.remove();
    } catch (error) {
      console.error('Error downloading chat file:', error);
      toast.error('Could not download the file', { description: 'Please try again.' });
    } finally {
      setBusy(false);
    }
  };
  return (
    <button
      type="button"
      onClick={save}
      aria-label={`Download ${name}`}
      title="Download to this device"
      className="shrink-0 inline-flex items-center justify-center h-9 w-9 rounded-full opacity-80 hover:opacity-100 hover:bg-foreground/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-current transition"
    >
      {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4" />}
    </button>
  );
};

export const ChatImage = ({ url, name }: { url: string; name: string }) => {
  const link = useChatFileUrl(url);
  const [open, setOpen] = useState(false);
  return (
    <div className="max-w-[240px] md:max-w-[320px]">
      {link ? (
        <button type="button" onClick={() => setOpen(true)} aria-label={`Open ${name}`} className="block rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-current">
          <img
            src={link}
            alt={name}
            className="max-w-[240px] md:max-w-[320px] rounded-lg object-cover cursor-pointer hover:opacity-90 transition-opacity"
            loading="lazy"
          />
        </button>
      ) : (
        <div className="w-[240px] h-[160px] rounded-lg bg-muted/40 animate-pulse" />
      )}
      <div className="flex items-center gap-1 mt-0.5">
        <p className="text-[11px] opacity-70 truncate min-w-0 flex-1">{name}</p>
        <ChatDownloadButton url={url} name={name} />
      </div>
      {link && open && <ChatMediaViewer open onClose={() => setOpen(false)} kind="image" link={link} url={url} name={name} />}
    </div>
  );
};

export const ChatFileLink = ({ url, name, isOwn, icon: Icon }: { url: string; name: string; isOwn: boolean; icon: LucideIcon }) => {
  const link = useChatFileUrl(url);
  return (
    <div className="flex items-center gap-1 max-w-[260px] md:max-w-[340px]">
      <a
        href={link ?? undefined}
        target="_blank"
        rel="noopener noreferrer"
        aria-disabled={!link}
        className={cn(
          'flex items-center gap-2 p-2 rounded-lg transition-colors min-w-0 flex-1',
          isOwn ? 'hover:bg-white/10' : 'hover:bg-muted/50',
          !link && 'opacity-60 pointer-events-none',
        )}
      >
        <Icon className="w-5 h-5 shrink-0" />
        <span className="text-sm truncate underline underline-offset-2">{name}</span>
      </a>
      <ChatDownloadButton url={url} name={name} />
    </div>
  );
};

/** A video preview in the chat; a tap plays it large over the app, straight from the original file. */
export const ChatVideo = ({ url, name }: { url: string; name: string }) => {
  const link = useChatFileUrl(url);
  const [open, setOpen] = useState(false);
  return (
    <div>
      {link ? (
        <button
          type="button"
          onClick={() => setOpen(true)}
          aria-label={`Play ${name}`}
          className="relative block rounded-lg overflow-hidden bg-black focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-current"
        >
          <video
            src={`${link}#t=0.1`}
            muted
            playsInline
            preload="metadata"
            aria-label={name}
            className="block w-[240px] md:w-[320px] max-h-[360px] pointer-events-none"
          />
          <span className="absolute inset-0 flex items-center justify-center bg-black/20 hover:bg-black/10 transition-colors">
            <span className="flex items-center justify-center h-14 w-14 rounded-full bg-black/60 text-white">
              <Play className="w-6 h-6 fill-current translate-x-0.5" />
            </span>
          </span>
        </button>
      ) : (
        <div className="w-[240px] h-[160px] rounded-lg bg-muted/40 animate-pulse" />
      )}
      <div className="flex items-center gap-1 mt-0.5 w-[240px] md:w-[320px]">
        <p className="text-[11px] opacity-70 truncate min-w-0 flex-1">{name}</p>
        <ChatDownloadButton url={url} name={name} />
      </div>
      {link && open && <ChatMediaViewer open onClose={() => setOpen(false)} kind="video" link={link} url={url} name={name} />}
    </div>
  );
};

/** A massive file that was sent in packed parts: one tap fetches, unpacks and saves the original. */
export const ChatPartsFile = ({ url, name, isOwn, icon: Icon }: { url: string; name: string; isOwn: boolean; icon: LucideIcon }) => {
  const [progress, setProgress] = useState<{ percent: number; note: string } | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const start = async () => {
    if (abortRef.current) {
      abortRef.current.abort();
      return;
    }
    const manifest = chatFilePath(url);
    if (!manifest) return;
    const controller = new AbortController();
    abortRef.current = controller;
    const meter = speedMeter();
    let shownAt = 0;
    try {
      await downloadParts({
        bucket: 'chat-files',
        manifest,
        name,
        signal: controller.signal,
        onProgress: (received, total) => {
          const now = Date.now();
          if (now - shownAt < 200 && received < total) return;
          shownAt = now;
          setProgress({ percent: transferPercent(received, total), note: transferNote(received, total, meter(received, now)) });
        },
      });
    } catch (error: any) {
      if (error?.name !== 'AbortError') {
        console.error('Error downloading file:', error);
        toast.error('Could not download the file', { description: error?.message || 'Please try again.' });
      }
    } finally {
      abortRef.current = null;
      setProgress(null);
    }
  };

  return (
    <button
      type="button"
      onClick={start}
      aria-label={progress ? `Cancel downloading ${name}` : `Download ${name}`}
      className={cn(
        'flex items-center gap-2 p-2 rounded-lg transition-colors text-left max-w-[260px] md:max-w-[340px] min-h-[44px]',
        isOwn ? 'hover:bg-white/10' : 'hover:bg-muted/50',
      )}
    >
      <Icon className="w-5 h-5 shrink-0" />
      <span className="min-w-0">
        <span className="block text-sm truncate underline underline-offset-2">{name}</span>
        <span className="block text-[11px] opacity-70 truncate" data-testid="chat-parts-status">
          {progress ? `${progress.percent}% • ${progress.note} • tap to cancel` : 'Large file • tap to download'}
        </span>
      </span>
    </button>
  );
};
