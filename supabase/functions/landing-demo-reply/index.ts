// Public: answers messages typed into the landing page's demo chat.
// No sign-in by design (visitors are strangers), so everything a caller can
// influence is tightly bounded: fixed personas, short history, short messages,
// short answers. It reads and returns no stored data.
import { corsHeaders } from "npm:@supabase/supabase-js@2/cors";
import { z } from "npm:zod@3";
import { GatewayError, streamResponse } from "npm:@lovable.dev/ai-gateway@0.2.1";
import type {} from "../_shared/ai-gateway/models.d.ts";
import { DEMO_LIMITS, demoPersona, tidyDemoReply } from "./demo.ts";

const Body = z.object({
  contact: z.enum(["1", "2", "3"]),
  messages: z
    .array(
      z.object({
        from: z.enum(["you", "them"]),
        text: z.string().trim().min(1).max(DEMO_LIMITS.messageChars),
      }),
    )
    .min(1)
    .max(DEMO_LIMITS.historyMessages),
});

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  const raw = await req.text();
  if (raw.length > DEMO_LIMITS.bodyChars) return json({ error: "Request too large" }, 413);

  let parsed;
  try {
    parsed = Body.safeParse(JSON.parse(raw));
  } catch {
    return json({ error: "Invalid JSON" }, 400);
  }
  if (!parsed.success) return json({ error: parsed.error.flatten().fieldErrors }, 400);

  const { contact, messages } = parsed.data;
  if (messages[messages.length - 1].from !== "you") {
    return json({ error: { messages: ["The last message must be from the visitor"] } }, 400);
  }

  try {
    const stream = await streamResponse({
      model: "openai/gpt-6-astra",
      instructions: demoPersona(contact),
      input: messages.map((m) => ({
        role: m.from === "you" ? ("user" as const) : ("assistant" as const),
        content: m.text,
      })),
      reasoning: { effort: "low" },
      max_output_tokens: DEMO_LIMITS.outputTokens,
    });

    let text = "";
    for await (const event of stream) {
      if (event.type === "response.output_text.delta") text += event.delta;
    }

    const reply = tidyDemoReply(text);
    if (!reply) return json({ error: "No reply" }, 502);
    return json({ reply });
  } catch (error) {
    if (error instanceof GatewayError) {
      console.error("landing-demo-reply gateway error", error.code, error.httpStatus, error.ids);
      return json({ error: "The demo assistant is unavailable right now" }, 503);
    }
    console.error("landing-demo-reply error", error);
    return json({ error: "Something went wrong" }, 500);
  }
});
