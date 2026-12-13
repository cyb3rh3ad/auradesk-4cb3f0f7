// Chat files are private: messages store the file's address, and the app swaps it for a
// short-lived link that only members of the chat can get.
import { supabase } from '@/integrations/supabase/client';
import { chatFilePath } from '@/lib/chatFilePath';

const BUCKET = 'chat-files';
const LINK_SECONDS = 3600;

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

/** A link that saves a chat file to the device under its real name, instead of opening it. */
export async function chatFileDownloadUrl(url: string, name: string): Promise<string | null> {
  const path = chatFilePath(url);
  if (!path) return url;
  const { data, error } = await supabase.storage.from(BUCKET).createSignedUrl(path, 300, { download: name });
  return error || !data?.signedUrl ? null : data.signedUrl;
}
