import { describe, expect, it } from "vitest";
import { dhakaToUtc, logWeekFor } from "@big-brain/shared";
import {
  dayParts,
  formatMonth,
  formatTakaExact,
  logWeekDayStates,
  logWeekLabel,
  logWeekNumber,
  logWeekRange,
  splitLine,
} from "./records-format";

const week = logWeekFor("2026-11-15");

describe("log week labels", () => {
  it("labels the Sunday to Thursday week", () => {
    expect(logWeekLabel(week)).toBe("Sun 15 Nov to Thu 19 Nov");
    expect(logWeekRange(week)).toBe("15 to 19 Nov");
    expect(logWeekNumber(week)).toBe(47);
  });

  it("names both months when a week spans them", () => {
    expect(logWeekRange(logWeekFor("2026-11-29"))).toBe("29 Nov to 3 Dec");
  });

  it("splits a day key into weekday and date", () => {
    expect(dayParts("2026-11-16")).toEqual({ weekday: "Mon", date: "16 Nov" });
  });
});

describe("logWeekDayStates", () => {
  it("marks logged, today, future and the Thursday deadline", () => {
    const days = logWeekDayStates(week, {
      now: dhakaToUtc(2026, 11, 18, 10, 41),
      loggedDays: ["2026-11-15", "2026-11-16"],
    });
    expect(days.map((d) => d.state)).toEqual(["logged", "logged", "empty", "today", "future"]);
    expect(days[4]?.isDeadline).toBe(true);
    expect(days[3]?.isToday).toBe(true);
  });

  it("marks empty days missing once the week ends without a submission", () => {
    const days = logWeekDayStates(week, { now: dhakaToUtc(2026, 11, 20, 10), loggedDays: ["2026-11-15"] });
    expect(days.map((d) => d.state)).toEqual(["logged", "missing", "missing", "missing", "missing"]);
    expect(days[4]?.isDeadline).toBe(false);
  });

  it("drops the deadline once submitted", () => {
    const days = logWeekDayStates(week, { now: dhakaToUtc(2026, 11, 18, 9), submitted: true });
    expect(days[4]?.isDeadline).toBe(false);
  });

  it("still counts Thursday 23:59 Dhaka as inside the week", () => {
    const days = logWeekDayStates(week, { now: dhakaToUtc(2026, 11, 19, 23, 59) });
    expect(days[4]?.state).toBe("today");
    expect(days[4]?.isDeadline).toBe(true);
  });
});

describe("formatting", () => {
  it("shows poisha only when present", () => {
    expect(formatTakaExact(120_000_000)).toBe("৳12,00,000");
    expect(formatTakaExact(6_200_050)).toBe("৳62,000.50");
  });

  it("formats months", () => {
    expect(formatMonth("2026-10")).toBe("October 2026");
  });

  it("splits a line at the caret", () => {
    expect(splitLine("Reviewed batch 07 and fixed labels", 17)).toEqual(["Reviewed batch 07", "and fixed labels"]);
    expect(splitLine("Done", 4)).toEqual(["Done", ""]);
  });
});
