import { describe, expect, it } from "vitest";
import { addDayKeys, countLeaveHalfDays, eachDayKey, isWorkingDay, leaveDaysLabel, leaveHalfDaysByYear, overBalanceMessage, weekWorkingDays } from "./leave";

describe("work week", () => {
  it("is Sunday to Thursday", () => {
    // 15 Nov 2026 is a Sunday.
    expect(eachDayKey("2026-11-15", "2026-11-21").map(isWorkingDay)).toEqual([true, true, true, true, true, false, false]);
  });
  it("lists a Log Book week's five days", () => {
    expect(weekWorkingDays("2026-11-15")).toEqual(["2026-11-15", "2026-11-16", "2026-11-17", "2026-11-18", "2026-11-19"]);
    expect(addDayKeys("2026-12-31", 1)).toBe("2027-01-01");
  });
});

describe("countLeaveHalfDays", () => {
  it("counts working days only, skipping Friday and Saturday", () => {
    // Thu 19 Nov to Sun 22 Nov: Thu and Sun count.
    expect(countLeaveHalfDays({ start: "2026-11-19", end: "2026-11-22" })).toBe(4);
    // A weekend alone uses nothing.
    expect(countLeaveHalfDays({ start: "2026-11-20", end: "2026-11-21" })).toBe(0);
  });
  it("skips company holidays", () => {
    // Mon 14 to Thu 17 Dec 2026 with Wed 16 Dec a holiday: 3 days.
    expect(countLeaveHalfDays({ start: "2026-12-14", end: "2026-12-17", holidays: ["2026-12-16"] })).toBe(6);
    expect(countLeaveHalfDays({ start: "2026-12-14", end: "2026-12-17" })).toBe(8);
    // A holiday on a weekend changes nothing.
    expect(countLeaveHalfDays({ start: "2026-12-14", end: "2026-12-17", holidays: ["2026-12-18"] })).toBe(8);
  });
  it("counts a morning or afternoon half day as one half day", () => {
    expect(countLeaveHalfDays({ start: "2026-11-18", end: "2026-11-18", part: "am" })).toBe(1);
    expect(countLeaveHalfDays({ start: "2026-11-18", end: "2026-11-18", part: "pm" })).toBe(1);
    expect(countLeaveHalfDays({ start: "2026-11-18", end: "2026-11-18", part: "full" })).toBe(2);
  });
  it("counts nothing for a half day on a weekend or holiday", () => {
    expect(countLeaveHalfDays({ start: "2026-11-20", end: "2026-11-20", part: "am" })).toBe(0);
    expect(countLeaveHalfDays({ start: "2026-12-16", end: "2026-12-16", part: "pm", holidays: ["2026-12-16"] })).toBe(0);
  });
  it("splits a request that crosses 31 December by year", () => {
    // Wed 30 Dec 2026, Thu 31 Dec, Sun 3 Jan 2027 (Fri 1 and Sat 2 Jan are weekend).
    const input = { start: "2026-12-30", end: "2027-01-03" };
    expect(leaveHalfDaysByYear(input)).toEqual({ "2026": 4, "2027": 2 });
    expect(countLeaveHalfDays(input)).toBe(6);
  });
  it("counts every day in calendar_days mode, holidays and weekends included", () => {
    // 7 days, Sunday to Saturday.
    expect(countLeaveHalfDays({ start: "2026-11-15", end: "2026-11-21", countMode: "calendar_days", holidays: ["2026-11-16"] })).toBe(14);
    // 112 calendar days.
    expect(countLeaveHalfDays({ start: "2026-12-01", end: addDayKeys("2026-12-01", 111), countMode: "calendar_days" })).toBe(224);
  });
});

describe("labels", () => {
  it("writes days and half days", () => {
    expect(leaveDaysLabel(1)).toBe("0.5 day");
    expect(leaveDaysLabel(2)).toBe("1 day");
    expect(leaveDaysLabel(3)).toBe("1.5 days");
    expect(leaveDaysLabel(4)).toBe("2 days");
  });
  it("says how many days are left when a request goes over", () => {
    expect(overBalanceMessage("Casual", 3, 6)).toBe("You have 1.5 days of casual leave left and this asks for 3 days. Ask for fewer days or pick Unpaid.");
  });
});
