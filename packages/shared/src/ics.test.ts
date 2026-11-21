import { describe, expect, it } from "vitest";
import { buildCalendar, nextDayKey, type IcsEvent } from "./ics";

const now = "2026-11-18T04:30:00.000Z";
const unfold = (ics: string) => ics.replace(/\r\n /g, "").split("\r\n");

const due: IcsEvent = {
  uid: "card-crd_1@big-brain",
  summary: "Due: SCR-42 Export to PDF",
  description: "Scriptor",
  url: "https://brain.test/projects/board/?id=prj&card=SCR-42",
  timing: { type: "allDay", date: "2026-11-30" },
};

const logbook: IcsEvent = {
  uid: "logbook@big-brain",
  summary: "Log Book due",
  timing: { type: "local", start: "2026-11-19T23:59", end: "2026-11-20T00:00", tzid: "Asia/Dhaka", rrule: "FREQ=WEEKLY;BYDAY=TH" },
};

describe("buildCalendar", () => {
  it("writes all-day deadlines as a one-day DATE event", () => {
    const lines = unfold(buildCalendar([due], { now }));
    expect(lines).toContain("DTSTART;VALUE=DATE:20261130");
    expect(lines).toContain("DTEND;VALUE=DATE:20261201");
    expect(lines).toContain("UID:card-crd_1@big-brain");
    expect(lines).toContain("SUMMARY:Due: SCR-42 Export to PDF");
    expect(lines).toContain("TRANSP:TRANSPARENT");
  });

  it("adds the Dhaka VTIMEZONE only when a local event needs it", () => {
    expect(buildCalendar([due], { now })).not.toContain("BEGIN:VTIMEZONE");
    const lines = unfold(buildCalendar([logbook], { now, name: "Big Brain" }));
    expect(lines).toContain("BEGIN:VTIMEZONE");
    expect(lines).toContain("TZID:Asia/Dhaka");
    expect(lines).toContain("DTSTART;TZID=Asia/Dhaka:20261119T235900");
    expect(lines).toContain("DTEND;TZID=Asia/Dhaka:20261120T000000");
    expect(lines).toContain("RRULE:FREQ=WEEKLY;BYDAY=TH");
    expect(lines).toContain("X-WR-CALNAME:Big Brain");
  });

  it("uses CRLF everywhere and folds long lines", () => {
    const ics = buildCalendar([{ ...due, description: "x".repeat(300) }], { now, refreshMinutes: 60 });
    expect(ics.endsWith("\r\n")).toBe(true);
    expect(ics.replace(/\r\n/g, "")).not.toContain("\n");
    for (const line of ics.split("\r\n")) expect(new TextEncoder().encode(line).length).toBeLessThanOrEqual(75);
    expect(unfold(ics)).toContain("REFRESH-INTERVAL;VALUE=DURATION:PT60M");
  });

  it("marks cancelled events", () => {
    expect(buildCalendar([{ ...due, status: "CANCELLED" }], { now })).toContain("STATUS:CANCELLED");
  });

  it("moves to the next day across months and years", () => {
    expect(nextDayKey("2026-12-31")).toBe("2027-01-01");
    expect(nextDayKey("2028-02-28")).toBe("2028-02-29");
  });
});
