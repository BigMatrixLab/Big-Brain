import { describe, expect, it } from "vitest";
import { logWeekNumber as sharedWeekNumber, recentLogWeeks } from "@big-brain/shared";
import { countLines, countPeople, logBookOf, weekName, weekRange, weekShortName } from "./week-format";

describe("week names", () => {
  it("names weeks like the WeekRail", () => {
    expect(weekName("2026-11-15")).toBe("Week 47");
    expect(weekShortName("2026-11-15")).toBe("W47");
    expect(weekRange("2026-11-15")).toBe("15 to 19 Nov");
    expect(weekRange("2026-11-29")).toBe("29 Nov to 3 Dec");
  });

  it("agrees with the sign-in prompt's numbering for two years of weeks", () => {
    for (const week of recentLogWeeks("2027-12-30T06:00:00Z", 104)) {
      expect(weekName(week.id)).toBe(`Week ${sharedWeekNumber(week.id)}`);
    }
  });

  it("counts in words", () => {
    expect(countLines(1)).toBe("1 line");
    expect(countLines(3)).toBe("3 lines");
    expect(countPeople(1)).toBe("1 person");
    expect(logBookOf("Nadia Karim")).toBe("Nadia Karim's Log Book");
  });
});
