import { useEffect, useState } from 'react';
import { chatFilePath } from '@/lib/chatFilePath';
import { resolveChatFileUrl } from '@/lib/chatFiles';

/** Openable link for a chat file; null while it loads or when the person may not see it. */
export function useChatFileUrl(url: string): string | null {
  const [resolved, setResolved] = useState<string | null>(() => (chatFilePath(url) ? null : url));

  useEffect(() => {
    let cancelled = false;
    if (!chatFilePath(url)) {
      setResolved(url);
      return;
    }
    setResolved(null);
    resolveChatFileUrl(url).then((link) => {
      if (!cancelled) setResolved(link);
    });
    return () => {
      cancelled = true;
    };
  }, [url]);

  return resolved;
}
