import { describe, expect, it } from "vitest";
import {
  dhakaDayKey,
  displayDayKey,
  displayTimeZone,
  displayToUtc,
  formatClock,
  formatDate,
  formatDateTime,
  formatDayKey,
  formatHour,
  formatRelative,
  formatShortDhakaDate,
  formatTime,
  formatTime24,
  formatTimeRange,
  setDisplayTimeZone,
  timeParts,
  timeZoneLabel,
  zoneAbbreviation,
} from "./time";
import { isLate, logWeekDays, logWeekFor, logWeekNumber, shiftLogWeek } from "./log-book";

describe("Dhaka formatting", () => {
  it("formats dates and times in Dhaka", () => {
    // 2026-11-19 20:30 UTC is Fri 20 Nov 02:30 in Dhaka.
    const at = "2026-11-19T20:30:00Z";
    expect(formatDate(at)).toBe("Fri 20 Nov 2026");
    expect(formatTime(at)).toBe("2:30 AM BST");
    expect(formatTime(at, { zone: false })).toBe("2:30 AM");
    expect(formatDateTime(at)).toBe("Fri 20 Nov 2026, 2:30 AM BST");
    expect(timeParts(at)).toEqual({ clock: "2:30", period: "AM", zone: "BST" });
    expect(formatTime24(at)).toBe("02:30");
    expect(dhakaDayKey(at)).toBe("2026-11-20");
  });
  it("shows people 12-hour times", () => {
    expect(formatClock("00:05")).toBe("12:05 AM");
    expect(formatClock("12:00")).toBe("12:00 PM");
    expect(formatClock("23:59")).toBe("11:59 PM");
    expect(formatHour(9)).toBe("9 AM");
    expect(formatHour(12)).toBe("12 PM");
    expect(formatHour(18)).toBe("6 PM");
    // 08:00 to 09:30 UTC is 2:00 to 3:30 PM Dhaka; 05:30 to 06:30 UTC is 11:30 AM to 12:30 PM.
    expect(formatTimeRange("2026-11-18T08:00:00Z", "2026-11-18T09:30:00Z")).toBe("2:00 to 3:30 PM BST");
    expect(formatTimeRange("2026-11-18T05:30:00Z", "2026-11-18T06:30:00Z")).toBe("11:30 AM to 12:30 PM BST");
    expect(formatTimeRange("2026-11-18T08:00:00Z", "2026-11-18T09:30:00Z", { zone: false })).toBe("2:00 to 3:30 PM");
  });
  it("shows times in the display time zone and keeps rules in Dhaka", () => {
    // 2026-11-19 20:30 UTC: Fri 02:30 in Dhaka, Thu 3:30 PM in New York (EST, UTC-5).
    const at = "2026-11-19T20:30:00Z";
    setDisplayTimeZone("America/New_York");
    try {
      expect(formatTime(at)).toBe("3:30 PM EST");
      expect(formatDate(at)).toBe("Thu 19 Nov 2026");
      expect(displayDayKey(at)).toBe("2026-11-19");
      expect(timeZoneLabel(at)).toBe("EST");
      expect(displayToUtc(2026, 11, 19, 9).toISOString()).toBe("2026-11-19T14:00:00.000Z");
      // Rules and form values stay in Dhaka.
      expect(dhakaDayKey(at)).toBe("2026-11-20");
      expect(formatTime24(at)).toBe("02:30");
      // Calendar days never shift.
      expect(formatDayKey("2026-11-20")).toBe("Fri 20 Nov 2026");
      expect(formatShortDhakaDate(at)).toBe("Fri 20 Nov");
    } finally {
      setDisplayTimeZone(undefined);
    }
    expect(formatTime(at)).toBe("2:30 AM BST");
    expect(timeZoneLabel(at)).toBe("BST");
  });
  it("names each zone the way people there say it, with daylight saving", () => {
    const winter = "2026-01-15T12:00:00Z";
    const summer = "2026-07-15T12:00:00Z";
    expect(zoneAbbreviation("Asia/Dhaka", winter)).toBe("BST");
    expect(zoneAbbreviation("Europe/Paris", winter)).toBe("CET");
    expect(zoneAbbreviation("Europe/Paris", summer)).toBe("CEST");
    expect(zoneAbbreviation("Europe/London", winter)).toBe("GMT");
    // British Summer Time is named apart from Bangladesh Standard Time.
    expect(zoneAbbreviation("Europe/London", summer)).toBe("BST (UK)");
    expect(zoneAbbreviation("America/Los_Angeles", summer)).toBe("PDT");
    expect(zoneAbbreviation("Asia/Kolkata", winter)).toBe("IST");
    expect(zoneAbbreviation("Asia/Dubai", winter)).toBe("GST");
    // No common name: the offset.
    expect(zoneAbbreviation("Etc/GMT-4", winter)).toBe("GMT+4");
  });
  it("ignores unknown time zones", () => {
    setDisplayTimeZone("Not/AZone");
    expect(displayTimeZone()).toBe("Asia/Dhaka");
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
