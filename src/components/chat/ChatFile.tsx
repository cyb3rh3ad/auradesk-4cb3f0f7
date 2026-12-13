import { useRef, useState } from 'react';
import type { LucideIcon } from 'lucide-react';
import { toast } from 'sonner';
import { chatFilePath } from '@/lib/chatFilePath';
import { downloadParts } from '@/lib/fileParts';
import { speedMeter, transferNote, transferPercent } from '@/lib/upload';
import { cn } from '@/lib/utils';
import { useChatFileUrl } from '@/hooks/useChatFileUrl';

export const ChatImage = ({ url, name }: { url: string; name: string }) => {
  const link = useChatFileUrl(url);
  return (
    <a href={link ?? undefined} target="_blank" rel="noopener noreferrer" className="block">
      {link ? (
        <img
          src={link}
          alt={name}
          className="max-w-[240px] md:max-w-[320px] rounded-lg object-cover cursor-pointer hover:opacity-90 transition-opacity"
          loading="lazy"
        />
      ) : (
        <div className="w-[240px] h-[160px] rounded-lg bg-muted/40 animate-pulse" />
      )}
      <p className="text-[11px] mt-1 opacity-70 truncate">{name}</p>
    </a>
  );
};

export const ChatFileLink = ({ url, name, isOwn, icon: Icon }: { url: string; name: string; isOwn: boolean; icon: LucideIcon }) => {
  const link = useChatFileUrl(url);
  return (
    <a
      href={link ?? undefined}
      target="_blank"
      rel="noopener noreferrer"
      aria-disabled={!link}
      className={cn(
        'flex items-center gap-2 p-2 rounded-lg transition-colors',
        isOwn ? 'hover:bg-white/10' : 'hover:bg-muted/50',
        !link && 'opacity-60 pointer-events-none',
      )}
    >
      <Icon className="w-5 h-5 shrink-0" />
      <span className="text-sm truncate underline underline-offset-2">{name}</span>
    </a>
  );
};

/** A video that plays in the chat straight from the original file, without downloading it first. */
export const ChatVideo = ({ url, name }: { url: string; name: string }) => {
  const link = useChatFileUrl(url);
  return (
    <div>
      {link ? (
        <video
          src={link}
          controls
          playsInline
          preload="metadata"
          aria-label={name}
          className="w-[240px] md:w-[320px] max-h-[360px] rounded-lg bg-black"
        />
      ) : (
        <div className="w-[240px] h-[160px] rounded-lg bg-muted/40 animate-pulse" />
      )}
      <a
        href={link ?? undefined}
        target="_blank"
        rel="noopener noreferrer"
        className="block text-[11px] mt-1 opacity-70 truncate underline underline-offset-2"
      >
        {name}
      </a>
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
