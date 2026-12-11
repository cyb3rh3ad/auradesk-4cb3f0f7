import { describe, expect, it } from "vitest";
import {
  DEMO_LIMITS,
  demoAiAllowed,
  splitDemoSpeaker,
  tidyDemoReply,
} from "../../supabase/functions/landing-demo-reply/demo";

describe("landing demo chat", () => {
  it("stops giving AI answers after the per-visitor allowance", () => {
    expect(demoAiAllowed(0)).toBe(true);
    expect(demoAiAllowed(DEMO_LIMITS.repliesPerVisitor - 1)).toBe(true);
    expect(demoAiAllowed(DEMO_LIMITS.repliesPerVisitor)).toBe(false);
  });

  it("keeps replies to one short message", () => {
    expect(tidyDemoReply('  "Sounds\n good!"  ')).toBe("Sounds good!");
    const long = tidyDemoReply("a".repeat(1000));
    expect(long.length).toBe(DEMO_LIMITS.replyChars);
    expect(long.endsWith("…")).toBe(true);
  });

  it("reads who is speaking in the group chat", () => {
    expect(splitDemoSpeaker("Alex: on it")).toEqual({ speaker: "Alex", text: "on it" });
    expect(splitDemoSpeaker("Sarah:works for me")).toEqual({ speaker: "Sarah", text: "works for me" });
    expect(splitDemoSpeaker("no prefix here")).toEqual({ speaker: null, text: "no prefix here" });
  });
});
