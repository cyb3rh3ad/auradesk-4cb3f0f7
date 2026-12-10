// Chat files are private: messages store the file's address, and the app swaps it for a
// short-lived link that only members of the chat can get.
import { supabase } from '@/integrations/supabase/client';

const BUCKET = 'chat-files';
const LINK_SECONDS = 3600;

/** The stored file path when `url` points at a chat file, otherwise null. */
export function chatFilePath(url: string): string | null {
  const match = url.match(/\/storage\/v1\/object\/(?:public\/|sign\/|authenticated\/)?chat-files\/([^?#]+)/);
  if (!match) return null;
  try {
    return decodeURIComponent(match[1]);
  } catch {
    return match[1];
  }
}

const cache = new Map<string, { url: string; expires: number }>();

/** A link the browser can open for a chat file; other addresses are returned unchanged. */
export async function resolveChatFileUrl(url: string): Promise<string | null> {
  const path = chatFilePath(url);
  if (!path) return url;
  const hit = cache.get(path);
  if (hit && hit.expires > Date.now()) return hit.url;
  const { data, error } = await supabase.storage.from(BUCKET).createSignedUrl(path, LINK_SECONDS);
  if (error || !data?.signedUrl) return null;
  // Renew a few minutes before the link runs out.
  cache.set(path, { url: data.signedUrl, expires: Date.now() + (LINK_SECONDS - 300) * 1000 });
  return data.signedUrl;
}
