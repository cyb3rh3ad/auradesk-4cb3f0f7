import * as DialogPrimitive from '@radix-ui/react-dialog';
import { X } from 'lucide-react';
import { TransformWrapper, TransformComponent } from 'react-zoom-pan-pinch';
import { ChatDownloadButton } from './ChatFile';

interface ChatMediaViewerProps {
  open: boolean;
  onClose: () => void;
  kind: 'image' | 'video';
  /** Openable link for the media. */
  link: string;
  /** Stored address, for the download button. */
  url: string;
  name: string;
}

/** Shows one chat photo or video large over the whole app, instead of in a new browser tab. */
export const ChatMediaViewer = ({ open, onClose, kind, link, url, name }: ChatMediaViewerProps) => (
  <DialogPrimitive.Root open={open} onOpenChange={(next) => !next && onClose()}>
    <DialogPrimitive.Portal>
      <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-black/85 backdrop-blur-md data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=closed]:animate-out data-[state=closed]:fade-out-0" />
      <DialogPrimitive.Content
        aria-describedby={undefined}
        data-testid="media-viewer"
        onClick={(e) => e.target === e.currentTarget && onClose()}
        className="fixed inset-0 z-50 flex flex-col text-white outline-none data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:zoom-in-95 data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=closed]:zoom-out-95 duration-200"
      >
        <div
          className="shrink-0 flex items-center gap-2 px-3 pb-2 sm:px-5"
          style={{ paddingTop: 'max(0.75rem, env(safe-area-inset-top))' }}
        >
          <DialogPrimitive.Title className="min-w-0 flex-1 truncate text-sm font-medium">{name}</DialogPrimitive.Title>
          <ChatDownloadButton url={url} name={name} />
          <DialogPrimitive.Close
            aria-label="Close"
            className="shrink-0 inline-flex items-center justify-center h-11 w-11 rounded-full bg-white/10 hover:bg-white/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white transition"
          >
            <X className="w-5 h-5" />
          </DialogPrimitive.Close>
        </div>
        <div
          className="flex-1 min-h-0 flex items-center justify-center px-3 sm:px-8"
          style={{ paddingBottom: 'max(1rem, env(safe-area-inset-bottom))' }}
          onClick={(e) => e.target === e.currentTarget && onClose()}
        >
          {kind === 'image' ? (
            <TransformWrapper maxScale={6} doubleClick={{ mode: 'toggle', step: 2 }}>
              <TransformComponent wrapperClass="!max-w-full !max-h-full rounded-2xl shadow-2xl">
                <img
                  src={link}
                  alt={name}
                  className="block max-w-[calc(100vw-1.5rem)] sm:max-w-[calc(100vw-4rem)] max-h-[calc(100dvh-6.5rem)] object-contain rounded-2xl"
                />
              </TransformComponent>
            </TransformWrapper>
          ) : (
            <video
              src={link}
              controls
              autoPlay
              playsInline
              aria-label={name}
              className="max-w-full max-h-full rounded-2xl shadow-2xl bg-black"
            />
          )}
        </div>
      </DialogPrimitive.Content>
    </DialogPrimitive.Portal>
  </DialogPrimitive.Root>
);
