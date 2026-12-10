import { describe, it, expect } from "vitest";
import { shouldEndForEveryone, INVITE_STALE_MS, RING_INTERVAL_MS, MAX_RINGS, callUserTopic } from "./callSignals";

describe("call ringing rules", () => {
  it("hanging up ends a one-to-one call for both people", () => {
    expect(shouldEndForEveryone(false)).toBe(true);
  });

  it("hanging up in a group call leaves the others talking", () => {
    expect(shouldEndForEveryone(true)).toBe(false);
  });

  it("an incoming call survives two missed rings before it disappears", () => {
    expect(INVITE_STALE_MS).toBeGreaterThan(RING_INTERVAL_MS * 2);
  });

  it("rings for about 36 seconds before giving up", () => {
    expect(RING_INTERVAL_MS * MAX_RINGS).toBe(36000);
  });

  it("each person has their own ringing channel", () => {
    expect(callUserTopic("abc")).toBe("call-user:abc");
    expect(callUserTopic("abc")).not.toBe(callUserTopic("abd"));
  });
});
