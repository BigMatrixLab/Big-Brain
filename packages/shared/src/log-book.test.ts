import { describe, expect, it } from "vitest";
import {
  isFutureLogWeek,
  isLate,
  isLogWeekOver,
  logWeekFor,
  logWeekNumber,
  logWeeksBetween,
  logWeekState,
  parseLogWeekId,
  recentLogWeeks,
  shiftLogWeek,
} from "./log-book";
import { dhakaToUtc } from "./time";

// Weeks run Sunday to Thursday in Dhaka (UTC+6). Late means after Thursday 23:59:59.999 Dhaka.

describe("Log Book week boundaries in Dhaka", () => {
  it("starts on Sunday 00:00 Dhaka, which is Saturday 18:00 UTC", () => {
    const week = logWeekFor("2026-11-18T04:30:00Z");
    expect(week.id).toBe("2026-11-15");
    expect(week.start.toISOString()).toBe("2026-11-14T18:00:00.000Z");
    expect(week.end.toISOString()).toBe("2026-11-19T17:59:59.999Z");
    expect(week.reminderAt.toISOString()).toBe("2026-11-20T04:00:00.000Z");
  });

  it("puts Saturday 23:59 Dhaka in the week that just ended, and Sunday 00:00 in the next", () => {
    expect(logWeekFor(dhakaToUtc(2026, 11, 21, 23, 59)).id).toBe("2026-11-15");
    expect(logWeekFor(dhakaToUtc(2026, 11, 22, 0, 0)).id).toBe("2026-11-22");
  });

  it("uses Dhaka, not UTC, near midnight", () => {
    // Saturday 19:00 UTC is already Sunday 01:00 in Dhaka.
    expect(logWeekFor("2026-11-14T19:00:00Z").id).toBe("2026-11-15");
    // Saturday 17:59 UTC is still Saturday 23:59 in Dhaka.
    expect(logWeekFor("2026-11-14T17:59:00Z").id).toBe("2026-11-08");
  });

  it("knows when a week is over or still in the future", () => {
    const week = logWeekFor("2026-11-18T04:30:00Z");
    expect(isLogWeekOver(week, dhakaToUtc(2026, 11, 19, 23, 59))).toBe(false);
    expect(isLogWeekOver(week, dhakaToUtc(2026, 11, 20, 0, 0))).toBe(true);
    expect(isFutureLogWeek(shiftLogWeek(week, 1), "2026-11-18T04:30:00Z")).toBe(true);
    expect(isFutureLogWeek(week, "2026-11-18T04:30:00Z")).toBe(false);
  });

  it("lists recent weeks oldest first, ending with this week", () => {
    const weeks = recentLogWeeks("2026-11-18T04:30:00Z", 3).map((w) => w.id);
    expect(weeks).toEqual(["2026-11-01", "2026-11-08", "2026-11-15"]);
    expect(logWeeksBetween(logWeekFor("2026-11-01T06:00:00Z"), logWeekFor("2026-11-18T06:00:00Z"))).toBe(2);
  });

  it("numbers weeks so a Sunday to Thursday week never straddles two numbers", () => {
    expect(logWeekNumber("2026-11-15")).toBe(47);
    expect(logWeekNumber("2026-12-27")).toBe(53);
  });
});

describe("late marking", () => {
  const week = logWeekFor("2026-11-18T04:30:00Z");

  it("is on time up to Thursday 23:59:59.999 Dhaka", () => {
    expect(isLate(week, "2026-11-19T17:59:59.999Z")).toBe(false);
    expect(isLate(week, "2026-11-19T18:00:00.000Z")).toBe(true);
  });

  it("derives the week state from the submission time", () => {
    const now = dhakaToUtc(2026, 11, 18, 10, 30);
    expect(logWeekState(week, now)).toBe("open");
    expect(logWeekState(week, now, dhakaToUtc(2026, 11, 18, 9, 0))).toBe("submitted");
    expect(logWeekState(shiftLogWeek(week, -1), now)).toBe("missing");
    expect(logWeekState(shiftLogWeek(week, -1), now, dhakaToUtc(2026, 11, 15, 9, 0))).toBe("late");
    expect(logWeekState(shiftLogWeek(week, 1), now)).toBe("future");
  });

  it("marks a Friday submission late, even before the 10:00 reminder", () => {
    expect(logWeekState(week, dhakaToUtc(2026, 11, 20, 9, 0), dhakaToUtc(2026, 11, 20, 8, 0))).toBe("late");
  });
});

describe("week ids from links", () => {
  it("accepts a Sunday and moves other days to their Sunday", () => {
    expect(parseLogWeekId("2026-11-15")?.id).toBe("2026-11-15");
    expect(parseLogWeekId("2026-11-19")?.id).toBe("2026-11-15");
    expect(parseLogWeekId("2026-11-21")?.id).toBe("2026-11-15");
  });

  it("rejects anything that is not a real date", () => {
    expect(parseLogWeekId(null)).toBeNull();
    expect(parseLogWeekId("")).toBeNull();
    expect(parseLogWeekId("week-47")).toBeNull();
    expect(parseLogWeekId("2026-02-30")).toBeNull();
    expect(parseLogWeekId("2026-13-01")).toBeNull();
  });
});
