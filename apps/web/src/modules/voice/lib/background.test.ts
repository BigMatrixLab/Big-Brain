import { describe, expect, it } from "vitest";
import { micNeedsRecovery } from "./background";

describe("micNeedsRecovery", () => {
  it("is false with no microphone or a live one", () => {
    expect(micNeedsRecovery(null)).toBe(false);
    expect(micNeedsRecovery({ readyState: "live", muted: false })).toBe(false);
  });
  it("is true when the browser ended it or left it silent", () => {
    expect(micNeedsRecovery({ readyState: "ended", muted: false })).toBe(true);
    expect(micNeedsRecovery({ readyState: "live", muted: true })).toBe(true);
  });
});
