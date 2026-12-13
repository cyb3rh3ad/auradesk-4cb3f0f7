import { describe, it, expect } from "vitest";
import { shouldEndForEveryone, INVITE_STALE_MS, RING_INTERVAL_MS, MAX_RINGS, callUserTopic, helpCallKey, helpRequestId, helpRoomName, helpScreenRole } from "./callSignals";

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

describe("help sessions", () => {
  it("connect both people in the help request's own room", () => {
    expect(helpRoomName("abc")).toBe("help-abc");
    expect(helpRequestId(helpCallKey("abc"))).toBe("abc");
    expect(helpRequestId("team:abc")).toBeNull();
  });

  it("the person who asked shares their screen and the helper watches", () => {
    expect(helpScreenRole({ conversationId: helpCallKey("abc"), isCaller: true })).toBe("view");
    expect(helpScreenRole({ conversationId: helpCallKey("abc"), isCaller: false })).toBe("share");
    expect(helpScreenRole({ conversationId: "abc", isCaller: false })).toBeUndefined();
  });
});
