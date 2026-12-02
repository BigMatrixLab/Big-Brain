import { describe, expect, it } from "vitest";
import { isNext7, next7Bounds } from "./next7";

describe("next7", () => {
  it("recognises only ?filter=next7", () => {
    expect(isNext7("next7")).toBe(true);
    expect(isNext7("week")).toBe(false);
    expect(isNext7(null)).toBe(false);
  });

  it("runs from the start of today to seven days from now", () => {
    const now = Date.parse("2026-12-02T10:00:00Z");
    const { from, to } = next7Bounds("2026-12-02", now);
    expect(Date.parse(from)).toBeLessThanOrEqual(now);
    expect(now - Date.parse(from)).toBeLessThan(86_400_000);
    expect(Date.parse(to) - now).toBe(7 * 86_400_000);
  });
});
