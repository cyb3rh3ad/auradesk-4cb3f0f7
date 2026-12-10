import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.57.2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    headers: { ...corsHeaders, "Content-Type": "application/json" },
    status,
  });

// Removes every file under a person's folder in a bucket.
async function emptyFolder(admin: ReturnType<typeof createClient>, bucket: string, folder: string) {
  for (let page = 0; page < 50; page++) {
    const { data: files } = await admin.storage.from(bucket).list(folder, { limit: 100 });
    if (!files || files.length === 0) return;
    await admin.storage.from(bucket).remove(files.map((f) => `${folder}/${f.name}`));
    if (files.length < 100) return;
  }
}

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const authHeader = req.headers.get("Authorization");
    if (!authHeader?.startsWith("Bearer ")) return json({ error: "Unauthorized" }, 401);

    const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
    const authClient = createClient(supabaseUrl, Deno.env.get("SUPABASE_ANON_KEY") ?? "", {
      auth: { persistSession: false },
    });
    const { data, error } = await authClient.auth.getUser(authHeader.replace("Bearer ", ""));
    const user = data?.user;
    if (error || !user) return json({ error: "Unauthorized" }, 401);

    const body = await req.json().catch(() => ({}));
    if (body?.confirm !== "DELETE") return json({ error: "Confirmation missing" }, 400);

    const admin = createClient(supabaseUrl, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "", {
      auth: { persistSession: false },
    });

    // The app owner cannot be removed here: with no owner, the next visitor would become one.
    const { data: ownerRole } = await admin
      .from("user_roles")
      .select("id")
      .eq("user_id", user.id)
      .eq("role", "owner")
      .maybeSingle();
    if (ownerRole) return json({ error: "The app owner account can't be deleted from here." }, 403);

    await emptyFolder(admin, "user-files", user.id);
    await emptyFolder(admin, "avatars", user.id);

    const { error: dataError } = await admin.rpc("delete_user_data", { _user: user.id });
    if (dataError) throw dataError;

    const { error: deleteError } = await admin.auth.admin.deleteUser(user.id);
    if (deleteError) throw deleteError;

    return json({ success: true });
  } catch (error) {
    console.error("[delete-account]", error);
    return json({ error: "Could not delete the account. Please try again." }, 500);
  }
});
