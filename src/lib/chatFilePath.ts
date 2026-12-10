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
