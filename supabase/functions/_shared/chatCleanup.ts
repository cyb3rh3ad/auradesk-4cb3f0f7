// Which stored file an erased chat message leaves behind. Pure, tested from src/test.

const ATTACHMENT = /^\[(?:file:.+?|voice:\d+)\]\((.+?)\)$/;
const STORED = /\/storage\/v1\/object\/(?:public\/|sign\/|authenticated\/)?chat-files\/([^?#]+)/;
const PARTS_MANIFEST = ".auraparts/manifest.json";

/**
 * The stored path of the file a message carried, or null. Only a file the sender uploaded
 * into that same chat counts (`<conversation>/<sender>/<file>`): message text is written by
 * people, so it must never be able to point the clean-up at somebody else's file.
 */
export function chatFileIn(content: string, conversationId: string, senderId: string): string | null {
  const address = content.match(ATTACHMENT)?.[1];
  const stored = address?.match(STORED)?.[1];
  if (!stored) return null;
  let path: string;
  try {
    path = decodeURIComponent(stored);
  } catch {
    return null;
  }
  const parts = path.split("/");
  if (parts.length < 3 || parts.some((p) => p === "" || p === "." || p === "..")) return null;
  if (parts[0] !== conversationId || parts[1] !== senderId) return null;
  return path;
}

/** The folder of a file stored in parts, or null for an ordinary file. */
export const partsFolderOf = (path: string): string | null =>
  path.endsWith(PARTS_MANIFEST) ? path.slice(0, -"/manifest.json".length) : null;
