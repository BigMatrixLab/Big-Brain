import { describe, expect, it } from "vitest";
import type { LeaveCalendarEntry } from "@big-brain/types";
import {
  dayKind,
  entriesOnDay,
  entryLabel,
  gridRange,
  hasLeaveErrors,
  holidayMap,
  leftLabel,
  monthGrid,
  parseDaysToHalfDays,
  partToSend,
  rangeLabel,
  shiftMonth,
  signedDaysLabel,
  usedLabel,
  usedPercent,
  validateLeave,
  type LeaveDraft,
} from "./leave-view";

const person = { id: "usr_nadia", name: "Nadia Karim", role: { id: "role_ra", name: "Research assistant", color: "#000000", defaultLevel: "member" as const } };
const entry = (over: Partial<LeaveCalendarEntry> = {}): LeaveCalendarEntry => ({
  id: "lvr_1",
  person,
  entityIds: ["solutions"],
  startOn: "2026-11-23",
  endOn: "2026-11-26",
  part: "full",
  halfDays: 8,
  status: "approved",
  redacted: true,
  ...over,
});
const draft: LeaveDraft = { typeId: "lvt_casual", start: "2026-12-06", end: "2026-12-07", part: "full", reason: "Family trip", coverUserId: "", personId: "" };

describe("month grid", () => {
  it("covers the month in whole Sunday to Saturday weeks", () => {
    const weeks = monthGrid("2026-11");
    expect(weeks.every((w) => w.length === 7)).toBe(true);
    expect(weeks[0]![0]).toBe("2026-11-01");
    expect(weeks.at(-1)!.at(-1)).toBe("2026-12-05");
  });
  it("starts on the Sunday before a month that starts mid-week", () => {
    expect(gridRange("2026-12")).toEqual({ from: "2026-11-29", to: "2027-01-02" });
  });
  it("moves across year ends", () => {
    expect(shiftMonth("2026-12", 1)).toBe("2027-01");
    expect(shiftMonth("2027-01", -1)).toBe("2026-12");
    expect(shiftMonth("2026-03", -3)).toBe("2025-12");
  });
});

describe("calendar days", () => {
  const holidays = holidayMap([{ id: "h1", day: "2026-12-16", name: "Victory Day", entityId: null }]);
  it("tells weekends and holidays from working days", () => {
    expect(dayKind("2026-11-20", holidays)).toBe("weekend");
    expect(dayKind("2026-12-16", holidays)).toBe("holiday");
    expect(dayKind("2026-11-23", holidays)).toBe("work");
  });
  it("shows people only on working days inside their leave", () => {
    const e = [entry({ startOn: "2026-11-19", endOn: "2026-11-23" })];
    expect(entriesOnDay(e, "2026-11-19", holidays)).toHaveLength(1);
    expect(entriesOnDay(e, "2026-11-20", holidays)).toHaveLength(0);
    expect(entriesOnDay(e, "2026-11-23", holidays)).toHaveLength(1);
    expect(entriesOnDay(e, "2026-11-24", holidays)).toHaveLength(0);
  });
});

describe("labels", () => {
  it("names a redacted entry by person only", () => {
    expect(entryLabel(entry())).toBe("Nadia Karim");
    expect(entryLabel(entry({ redacted: false, type: { id: "t", name: "Casual", code: "casual" } }))).toBe("Nadia Karim, Casual");
    expect(entryLabel(entry({ startOn: "2026-11-23", endOn: "2026-11-23", part: "am", halfDays: 1 }))).toBe("Nadia Karim (morning)");
  });
  it("writes ranges and half days", () => {
    expect(rangeLabel("2026-11-20", "2026-11-20")).toBe("Fri 20 Nov 2026");
    expect(rangeLabel("2026-11-20", "2026-11-23")).toBe("Fri 20 Nov 2026 to Mon 23 Nov 2026");
    expect(rangeLabel("2026-11-23", "2026-11-23", "pm")).toBe("Mon 23 Nov 2026, afternoon");
  });
  it("shows balances", () => {
    expect(leftLabel({ leftHalfDays: 17 })).toBe("8.5 days");
    expect(leftLabel({ leftHalfDays: null })).toBe("No limit");
    expect(leftLabel({ leftHalfDays: -2 })).toBe("0 days");
    expect(usedLabel({ usedHalfDays: 4, pendingHalfDays: 2 })).toBe("2 days used, 1 day pending");
    expect(usedLabel({ usedHalfDays: 0, pendingHalfDays: 0 })).toBe("0 days used");
    expect(usedPercent({ yearlyHalfDays: 20, adjustmentHalfDays: 0, usedHalfDays: 5 })).toBe(25);
    expect(usedPercent({ yearlyHalfDays: null, adjustmentHalfDays: 0, usedHalfDays: 5 })).toBeUndefined();
  });
});

describe("request form", () => {
  it("accepts a complete draft", () => {
    expect(hasLeaveErrors(validateLeave(draft))).toBe(false);
  });
  it("asks for what is missing", () => {
    const errors = validateLeave({ ...draft, typeId: "", start: "", end: "", reason: "ok" });
    expect(Object.keys(errors).sort()).toEqual(["end", "reason", "start", "typeId"]);
  });
  it("refuses a last day before the first", () => {
    expect(validateLeave({ ...draft, end: "2026-12-01" }).end).toMatch(/on or after/);
  });
  it("needs a person when recording", () => {
    expect(validateLeave(draft, "record").personId).toBeDefined();
    expect(validateLeave({ ...draft, personId: "usr_nadia" }, "record").personId).toBeUndefined();
  });
  it("limits the reason", () => {
    expect(validateLeave({ ...draft, reason: "x".repeat(510) }).reason).toMatch(/10 characters/);
  });
  it("sends a half day only for a single day", () => {
    expect(partToSend({ start: "2026-12-06", end: "2026-12-06", part: "am" })).toBe("am");
    expect(partToSend({ start: "2026-12-06", end: "2026-12-07", part: "am" })).toBe("full");
  });
});

describe("adjustment days", () => {
  it("turns days into half days", () => {
    expect(parseDaysToHalfDays("2")).toBe(4);
    expect(parseDaysToHalfDays("-1.5")).toBe(-3);
    expect(parseDaysToHalfDays("+0.5")).toBe(1);
  });
  it("refuses zero, thirds and words", () => {
    expect(parseDaysToHalfDays("0")).toBeNull();
    expect(parseDaysToHalfDays("0.3")).toBeNull();
    expect(parseDaysToHalfDays("two")).toBeNull();
    expect(parseDaysToHalfDays("")).toBeNull();
  });
  it("labels the sign", () => {
    expect(signedDaysLabel(3)).toBe("+1.5 days");
    expect(signedDaysLabel(-2)).toBe("-1 day");
  });
});
