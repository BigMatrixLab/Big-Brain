import { logWeekFor } from "@big-brain/shared";
import { describe, expect, it } from "vitest";
import { isBeforeStart } from "../src/modules/logbook/service";

// Thu 10 Dec 2026, 13:00 Dhaka.
const NOW = Date.parse("2026-12-10T07:00:00Z");

describe("isBeforeStart", () => {
  it("keeps the current week open for someone who joined this week", () => {
    const joinedAt = "2026-12-08T05:00:00Z";
    expect(isBeforeStart({ joinedAt }, logWeekFor(NOW), NOW)).toBe(false);
  });

  it("still closes weeks before the person joined", () => {
    const joinedAt = "2026-12-08T05:00:00Z";
    const lastWeek = logWeekFor(Date.parse("2026-12-03T07:00:00Z"));
    expect(isBeforeStart({ joinedAt }, lastWeek, NOW)).toBe(true);
  });
});
