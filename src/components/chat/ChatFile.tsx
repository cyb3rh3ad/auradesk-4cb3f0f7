import type { LucideIcon } from 'lucide-react';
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
