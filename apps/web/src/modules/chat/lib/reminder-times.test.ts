import { describe, expect, it } from "vitest";
import { customReminderTime, reminderProblem, reminderTime } from "./reminder-times";

const NOW = Date.parse("2026-11-20T10:00:00.000Z"); // 16:00 in Dhaka

describe("reminder times", () => {
  it("adds minutes and hours to now", () => {
    expect(reminderTime("20m", NOW)).toBe("2026-11-20T10:20:00.000Z");
    expect(reminderTime("1h", NOW)).toBe("2026-11-20T11:00:00.000Z");
    expect(reminderTime("3h", NOW)).toBe("2026-11-20T13:00:00.000Z");
  });

  it("means 9:00 in Dhaka the next day", () => {
    expect(reminderTime("tomorrow", NOW)).toBe("2026-11-21T03:00:00.000Z");
    // Late evening in Dhaka is already the next UTC day, tomorrow is still the next Dhaka day.
    expect(reminderTime("tomorrow", Date.parse("2026-11-20T19:30:00.000Z"))).toBe("2026-11-22T03:00:00.000Z");
  });

  it("reads a Dhaka date and time", () => {
    expect(customReminderTime("2026-11-25", "15:30")).toBe("2026-11-25T09:30:00.000Z");
    expect(customReminderTime("", "15:30")).toBeNull();
    expect(customReminderTime("2026-11-25", "")).toBeNull();
  });

  it("explains a time it cannot use", () => {
    expect(reminderProblem(null, NOW)).toContain("Choose a date");
    expect(reminderProblem("2026-11-20T10:00:30.000Z", NOW)).toContain("at least a minute");
    expect(reminderProblem("2028-01-01T00:00:00.000Z", NOW)).toContain("within a year");
    expect(reminderProblem("2026-11-20T12:00:00.000Z", NOW)).toBeNull();
  });
});
