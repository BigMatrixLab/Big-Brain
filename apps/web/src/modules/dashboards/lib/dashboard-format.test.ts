import { describe, expect, it } from "vitest";
import {
  entityNames,
  groupMeetingsByDay,
  lateMissingText,
  logBookAction,
  matrixWeeks,
  meetingEnded,
  meetingTimeRange,
  missingWeeksText,
  percent,
  plural,
} from "./dashboard-format";

// Fixture now: Wed 18 Nov 2026, 10:30 Dhaka.
const NOW = Date.parse("2026-11-18T04:30:00Z");

describe("entityNames", () => {
  it("names one or both entities in a fixed order", () => {
    expect(entityNames(["lab"])).toBe("Lab");
    expect(entityNames(["lab", "solutions"])).toBe("Company and Lab");
  });
});

describe("groupMeetingsByDay", () => {
  it("groups by Dhaka day with Today and Tomorrow", () => {
    const meetings = [
      { id: "a", start: "2026-11-18T05:00:00Z" },
      { id: "b", start: "2026-11-18T09:00:00Z" },
      { id: "c", start: "2026-11-18T19:00:00Z" }, // Thu 01:00 Dhaka
      { id: "d", start: "2026-11-22T05:00:00Z" },
    ];
    const groups = groupMeetingsByDay(meetings, NOW);
    expect(groups.map((g) => g.label)).toEqual(["Today", "Tomorrow", "Sun 22 Nov"]);
    expect(groups[0]?.items.map((m) => m.id)).toEqual(["a", "b"]);
  });
});

describe("meetings", () => {
  it("formats the time range in Dhaka time and knows when one has ended", () => {
    const m = { start: "2026-11-18T05:00:00Z", end: "2026-11-18T05:45:00Z" };
    expect(meetingTimeRange(m)).toBe("11:00 to 11:45 AM BST");
    expect(meetingEnded(m, NOW)).toBe(false);
    expect(meetingEnded({ end: "2026-11-18T03:45:00Z" }, NOW)).toBe(true);
  });
});

describe("logBookAction", () => {
  it("offers the next step for each state, Solid until submitted", () => {
    expect(logBookAction("not_started")).toEqual({ word: "Not started", label: "Write this week's log", solid: true });
    expect(logBookAction("draft").label).toBe("Continue your log");
    expect(logBookAction("submitted").solid).toBe(false);
  });
});

describe("Log Book text", () => {
  it("lists missing week numbers", () => {
    expect(missingWeeksText([])).toBe("");
    expect(missingWeeksText([{ weekId: "2026-11-08" }])).toBe("Week 46");
    expect(missingWeeksText([{ weekId: "2026-10-25" }, { weekId: "2026-11-08" }])).toBe("Weeks 44 and 46");
  });

  it("summarises late and missing", () => {
    expect(lateMissingText({ late: 0, missing: 0 })).toBe("");
    expect(lateMissingText({ late: 1, missing: 2 })).toBe("1 late, 2 missing");
  });

  it("labels Matrix columns with the week number", () => {
    const weeks = matrixWeeks([{ weekId: "2026-11-15", start: "2026-11-14T18:00:00.000Z", end: "x" }]);
    expect(weeks).toEqual([{ id: "2026-11-15", label: "W47", start: "2026-11-14T18:00:00.000Z" }]);
  });
});

describe("numbers", () => {
  it("rounds and clamps percentages", () => {
    expect(percent(6, 9)).toBe(67);
    expect(percent(3, 0)).toBe(0);
    expect(percent(12, 10)).toBe(100);
  });

  it("pluralises", () => {
    expect(plural(1, "card")).toBe("1 card");
    expect(plural(2, "card")).toBe("2 cards");
  });
});
