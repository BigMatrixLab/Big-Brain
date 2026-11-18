import { describe, expect, it } from "vitest";
import { dhakaDayKey, formatDate, formatRelative, formatTime } from "./time";
import { isLate, logWeekDays, logWeekFor, logWeekNumber, shiftLogWeek } from "./log-book";

describe("Dhaka formatting", () => {
  it("formats dates and times in Dhaka", () => {
    // 2026-11-19 20:30 UTC is Fri 20 Nov 02:30 in Dhaka.
    const at = "2026-11-19T20:30:00Z";
    expect(formatDate(at)).toBe("Fri 20 Nov 2026");
    expect(formatTime(at)).toBe("02:30");
    expect(dhakaDayKey(at)).toBe("2026-11-20");
  });
  it("uses three-letter months", () => {
    expect(formatDate("2026-09-10T06:00:00Z")).toBe("Thu 10 Sep 2026");
  });
  it("says relative times", () => {
    const now = "2026-11-18T08:00:00Z";
    expect(formatRelative("2026-11-18T07:59:40Z", now)).toBe("Just now");
    expect(formatRelative("2026-11-18T07:55:00Z", now)).toBe("5 min ago");
    expect(formatRelative("2026-11-17T08:00:00Z", now)).toBe("Yesterday");
  });
});

describe("Log Book weeks (Sunday to Thursday, Asia/Dhaka)", () => {
  it("starts on Sunday 00:00 Dhaka", () => {
    // Sun 15 Nov 2026 00:30 Dhaka = Sat 14 Nov 18:30 UTC.
    const week = logWeekFor("2026-11-14T18:30:00Z");
    expect(week.id).toBe("2026-11-15");
    expect(week.start.toISOString()).toBe("2026-11-14T18:00:00.000Z");
  });
  it("keeps Saturday 23:59 Dhaka in the previous week", () => {
    expect(logWeekFor("2026-11-14T17:59:00Z").id).toBe("2026-11-08");
  });
  it("puts Friday in the week just ended, with the reminder at Friday 10:00 Dhaka", () => {
    const week = logWeekFor("2026-11-20T03:00:00Z"); // Fri 09:00 Dhaka
    expect(week.id).toBe("2026-11-15");
    expect(week.reminderAt.toISOString()).toBe("2026-11-20T04:00:00.000Z");
  });
  it("marks submissions after the end of Thursday Dhaka as late", () => {
    const week = logWeekFor("2026-11-17T06:00:00Z");
    expect(isLate(week, "2026-11-19T17:59:59Z")).toBe(false); // Thu 23:59:59 Dhaka
    expect(isLate(week, "2026-11-19T18:00:01Z")).toBe(true); // Fri 00:00:01 Dhaka
  });
  it("lists Sunday to Thursday and shifts weeks", () => {
    const week = logWeekFor("2026-11-17T06:00:00Z");
    expect(logWeekDays(week)).toEqual(["2026-11-15", "2026-11-16", "2026-11-17", "2026-11-18", "2026-11-19"]);
    expect(shiftLogWeek(week, -1).id).toBe("2026-11-08");
  });
  it("numbers weeks by the ISO week of their Thursday", () => {
    expect(logWeekNumber("2026-11-15")).toBe(47);
    expect(logWeekNumber(logWeekFor("2026-11-17T06:00:00Z").start)).toBe(47);
    expect(logWeekNumber("2026-12-27")).toBe(53); // Thu 31 Dec 2026
    expect(logWeekNumber("2027-01-03")).toBe(1);
  });
});
