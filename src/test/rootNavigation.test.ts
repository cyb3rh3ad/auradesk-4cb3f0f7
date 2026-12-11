import { describe, expect, it } from "vitest";
import { shouldRedirectFromRootToAuth } from "@/lib/rootNavigation";

describe("shouldRedirectFromRootToAuth", () => {
  it("keeps sending installed apps to login on their initial root visit", () => {
    expect(shouldRedirectFromRootToAuth(true, false)).toBe(true);
  });

  it("shows the landing page when the login back button requests it", () => {
    expect(shouldRedirectFromRootToAuth(true, true)).toBe(false);
  });

  it("keeps the normal browser landing page unchanged", () => {
    expect(shouldRedirectFromRootToAuth(false, false)).toBe(false);
  });
});
