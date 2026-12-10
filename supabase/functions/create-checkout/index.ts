import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import Stripe from "https://esm.sh/stripe@18.5.0";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.57.2";
import { appReturnUrl, PRICE_IDS, promoProblem } from "../_shared/rules.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    headers: { ...corsHeaders, "Content-Type": "application/json" },
    status,
  });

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
    const { data } = await authClient.auth.getUser(authHeader.replace("Bearer ", ""));
    const user = data.user;
    if (!user?.email) return json({ error: "Unauthorized" }, 401);

    const body = await req.json().catch(() => ({}));
    const priceId = typeof body.priceId === "string" ? body.priceId : "";
    const promoCodeId = typeof body.promoCodeId === "string" ? body.promoCodeId : null;
    if (!PRICE_IDS[priceId]) return json({ error: "Unknown plan" }, 400);

    const admin = createClient(supabaseUrl, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "", {
      auth: { persistSession: false },
    });
    const stripe = new Stripe(Deno.env.get("STRIPE_SECRET_KEY") || "", { apiVersion: "2025-08-27.basil" });

    // The discount comes from the stored promo code, never from the browser.
    let couponId: string | null = null;
    if (promoCodeId) {
      const { data: promo } = await admin.from("promo_codes").select("*").eq("id", promoCodeId).maybeSingle();
      const { data: usage } = await admin
        .from("promo_code_usage")
        .select("id")
        .eq("promo_code_id", promoCodeId)
        .eq("user_id", user.id)
        .limit(1);
      const problem = promoProblem(promo, (usage?.length ?? 0) > 0, new Date());
      if (problem) return json({ error: problem }, 400);
      couponId = `PROMO_${promo.code}`;
      await stripe.coupons.retrieve(couponId);
    }

    const customers = await stripe.customers.list({ email: user.email, limit: 1 });
    const customerId = customers.data[0]?.id;
    const origin = req.headers.get("origin");

    const session = await stripe.checkout.sessions.create({
      customer: customerId,
      customer_email: customerId ? undefined : user.email,
      line_items: [{ price: priceId, quantity: 1 }],
      mode: "subscription",
      success_url: appReturnUrl(origin, "/subscription?success=true"),
      cancel_url: appReturnUrl(origin, "/subscription?canceled=true"),
      ...(couponId ? { discounts: [{ coupon: couponId }] } : {}),
    });

    if (couponId && promoCodeId) {
      const { error: usageError } = await admin.from("promo_code_usage").insert({
        promo_code_id: promoCodeId,
        user_id: user.id,
        stripe_coupon_id: couponId,
      });
      if (usageError) console.error("[create-checkout] promo usage not recorded:", usageError.message);
    }

    return json({ url: session.url });
  } catch (error) {
    console.error("[create-checkout]", error);
    return json({ error: error instanceof Error ? error.message : "Unknown error" }, 500);
  }
});
