import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { aiUseAllowed, weekStart, weeklyAiLimit } from "./rules.ts";

/** Counts one AI action for the user, or refuses when the weekly limit is used up. */
export async function countAiUse(userId: string): Promise<{ allowed: boolean; limit: number | null }> {
  const admin = createClient(
    Deno.env.get("SUPABASE_URL") ?? "",
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "",
    { auth: { persistSession: false } },
  );
  const { data: sub } = await admin.from("user_subscriptions").select("plan").eq("user_id", userId).maybeSingle();
  const plan = sub?.plan ?? "free";
  const limit = weeklyAiLimit(plan);
  const week = weekStart(new Date());

  const { data: rows } = await admin
    .from("ai_token_usage")
    .select("id, tokens_used")
    .eq("user_id", userId)
    .eq("week_start", week)
    .limit(1);
  const row = rows?.[0];
  const used = row?.tokens_used ?? 0;
  if (!aiUseAllowed(plan, used)) return { allowed: false, limit };

  if (row) {
    await admin.from("ai_token_usage").update({ tokens_used: used + 1 }).eq("id", row.id);
  } else {
    await admin.from("ai_token_usage").insert({ user_id: userId, week_start: week, tokens_used: 1 });
  }
  return { allowed: true, limit };
}

export function quotaExceeded(limit: number | null, corsHeaders: Record<string, string>): Response {
  return new Response(
    JSON.stringify({
      error: `You've used your ${limit} AI actions for this week. Upgrade your plan for more.`,
      code: "ai_weekly_limit",
    }),
    { status: 429, headers: { ...corsHeaders, "Content-Type": "application/json" } },
  );
}
