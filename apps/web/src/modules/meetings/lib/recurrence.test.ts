import { describe, expect, it } from "vitest";
import {
  NO_REPEAT,
  describeRecurrence,
  repeatDraftFrom,
  repeatDraftToRule,
  repeatEndProblem,
  validateRepeatField,
  type RepeatDraft,
} from "./recurrence";

const SUN = "2026-11-22T04:00:00Z"; // Sun 22 Nov 2026, 10:00 Dhaka
const LATE = "2026-11-21T19:00:00Z"; // Sun 22 Nov 01:00 Dhaka, still Saturday in UTC

describe("describeRecurrence", () => {
  it("names the weekday in Dhaka time", () => {
    expect(describeRecurrence({ frequency: "weekly", interval: 1, until: null, count: null }, SUN)).toBe("Weekly on Sunday");
    expect(describeRecurrence({ frequency: "weekly", interval: 1, until: null, count: null }, LATE)).toBe("Weekly on Sunday");
  });

  it("says every N, the end date and the count", () => {
    expect(describeRecurrence({ frequency: "weekly", interval: 2, until: "2026-12-31", count: null }, SUN)).toBe("Every 2 weeks on Sunday, until Thu 31 Dec");
    expect(describeRecurrence({ frequency: "daily", interval: 1, until: null, count: null }, SUN)).toBe("Daily");
    expect(describeRecurrence({ frequency: "daily", interval: 3, until: null, count: 10 }, SUN)).toBe("Every 3 days, 10 times");
    expect(describeRecurrence({ frequency: "monthly", interval: 1, until: null, count: 6 }, "2026-11-23T05:00:00Z")).toBe("Monthly on day 23, 6 times");
  });
});

describe("the repeat part of the form", () => {
  const custom: RepeatDraft = { ...NO_REPEAT, repeat: "custom", every: "3", unit: "day", ends: "after", count: "10" };

  it("turns choices into a rule and back", () => {
    expect(repeatDraftToRule(NO_REPEAT)).toBeNull();
    expect(repeatDraftToRule({ ...NO_REPEAT, repeat: "weekly" })).toEqual({ frequency: "weekly", interval: 1, until: null, count: null });
    expect(repeatDraftToRule(custom)).toEqual({ frequency: "daily", interval: 3, until: null, count: 10 });
    expect(repeatDraftToRule({ ...NO_REPEAT, repeat: "monthly", ends: "on", until: "2027-05-31" })).toEqual({ frequency: "monthly", interval: 1, until: "2027-05-31", count: null });
    expect(repeatDraftFrom({ frequency: "daily", interval: 3, until: null, count: 10 })).toEqual(custom);
    expect(repeatDraftFrom({ frequency: "weekly", interval: 1, until: "2026-12-23", count: null })).toMatchObject({ repeat: "weekly", ends: "on", until: "2026-12-23" });
  });

  it("says how to fix each repeat field", () => {
    expect(validateRepeatField("repeatEvery", { ...custom, every: "0" }, "2026-11-22")).toBe("Enter a number of days from 1 to 52.");
    expect(validateRepeatField("repeatCount", { ...custom, count: "1" }, "2026-11-22")).toBe("Enter a number of meetings from 2 to 200.");
    expect(validateRepeatField("repeatUntil", { ...custom, ends: "on", until: "2026-11-22" }, "2026-11-22")).toBe("Choose an end date after the first meeting.");
    expect(validateRepeatField("repeatUntil", { ...custom, ends: "on", until: "" }, "2026-11-22")).toBe("Choose the date of the last meeting.");
    expect(validateRepeatField("repeatEvery", { ...NO_REPEAT, every: "x" }, "2026-11-22")).toBeUndefined();
  });

  it("asks custom repeats for an end", () => {
    expect(repeatEndProblem({ ...custom, ends: "never" })).toBe("Choose when a custom repeat ends.");
    expect(repeatEndProblem({ ...NO_REPEAT, repeat: "weekly" })).toBeUndefined();
  });
});
