// Runs on a schedule: erases chat messages whose timer has run out, then the files they carried.
// Only the scheduler may call it.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.57.2";
import { authenticateCronRequest } from "../_shared/cron-auth.ts";
import { chatFileIn, partsFolderOf } from "../_shared/chatCleanup.ts";

const BUCKET = "chat-files";
const BATCH = 500;
const MAX_ROUNDS = 20;

Deno.serve(async (req) => {
  const denied = authenticateCronRequest(req);
  if (denied) return denied;

  try {
    const admin = createClient(Deno.env.get("SUPABASE_URL") ?? "", Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "", {
      auth: { persistSession: false },
    });

    let messages = 0;
    let files = 0;
    for (let round = 0; round < MAX_ROUNDS; round++) {
      const { data, error } = await admin.rpc("clear_expired_chat_messages", { _limit: BATCH });
      if (error) throw error;
      const rows = (data ?? []) as Array<{ conversation_id: string; sender_id: string; content: string }>;
      messages += rows.length;

      const single: string[] = [];
      for (const row of rows) {
        const path = chatFileIn(row.content ?? "", row.conversation_id, row.sender_id);
        if (!path) continue;
        const folder = partsFolderOf(path);
        if (!folder) {
          single.push(path);
          continue;
        }
        for (let page = 0; page < 200; page++) {
          const { data: parts } = await admin.storage.from(BUCKET).list(folder, { limit: 1000 });
          if (!parts || parts.length === 0) break;
          const { data: removed } = await admin.storage.from(BUCKET).remove(parts.map((p) => `${folder}/${p.name}`));
          if (!removed || removed.length === 0) break;
        }
        files++;
      }
      for (let i = 0; i < single.length; i += 100) {
        const { error: failed } = await admin.storage.from(BUCKET).remove(single.slice(i, i + 100));
        if (failed) console.error("[clear-chats] files left behind", failed.message);
        else files += Math.min(100, single.length - i);
      }
      if (rows.length < BATCH) break;
    }

    return new Response(JSON.stringify({ messages, files }), { headers: { "Content-Type": "application/json" } });
  } catch (error) {
    console.error("[clear-chats]", error);
    return new Response(JSON.stringify({ error: "Clean-up failed" }), { status: 500, headers: { "Content-Type": "application/json" } });
  }
});
