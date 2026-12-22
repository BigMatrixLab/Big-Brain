import { describe, expect, it } from "vitest";
import {
  addMinutesToTime,
  dhakaDayBounds,
  dhakaInputToIso,
  formatDuration,
  formatTimeRange,
  groupByDhakaDay,
  isoToDhakaInputs,
  minutesBetween,
  startsSoonLabel,
} from "./time";

const NOW = "2026-11-18T04:30:00Z"; // Wed 18 Nov 2026, 10:30 Dhaka

describe("Dhaka time input to UTC", () => {
  it("turns a Dhaka date and time into a UTC instant", () => {
    expect(dhakaInputToIso("2026-11-19", "15:30")).toBe("2026-11-19T09:30:00.000Z");
  });

  it("moves to the previous UTC day before 06:00 Dhaka", () => {
    expect(dhakaInputToIso("2026-11-19", "05:15")).toBe("2026-11-18T23:15:00.000Z");
  });

  it("rejects missing or impossible values", () => {
    expect(dhakaInputToIso("", "10:00")).toBeNull();
    expect(dhakaInputToIso("2026-11-19", "")).toBeNull();
    expect(dhakaInputToIso("2026-02-30", "10:00")).toBeNull();
    expect(dhakaInputToIso("2026-11-19", "24:00")).toBeNull();
  });

  it("round-trips to form values", () => {
    expect(isoToDhakaInputs("2026-11-18T23:15:00.000Z")).toEqual({ date: "2026-11-19", time: "05:15" });
  });

  it("gives a Dhaka day's UTC bounds", () => {
    expect(dhakaDayBounds("2026-11-18")).toEqual({ from: "2026-11-17T18:00:00.000Z", to: "2026-11-18T18:00:00.000Z" });
  });
});

describe("time labels", () => {
  it("formats ranges and durations", () => {
    expect(formatTimeRange("2026-11-18T05:00:00Z", "2026-11-18T06:30:00Z")).toBe("11:00 AM to 12:30 PM BST");
    expect(formatDuration("2026-11-18T05:00:00Z", "2026-11-18T05:15:00Z")).toBe("15 min");
    expect(formatDuration("2026-11-18T05:00:00Z", "2026-11-18T06:00:00Z")).toBe("1 h");
    expect(formatDuration("2026-11-18T05:00:00Z", "2026-11-18T06:30:00Z")).toBe("1 h 30 min");
  });

  it("adds minutes to a time without passing midnight", () => {
    expect(addMinutesToTime("10:30", 60)).toBe("11:30");
    expect(addMinutesToTime("23:30", 60)).toBe("23:59");
    expect(addMinutesToTime("", 60)).toBe("");
    expect(minutesBetween("10:00", "11:30")).toBe(90);
    expect(minutesBetween("10:00", "")).toBeNull();
  });

  it("says when a meeting is on now or starting soon", () => {
    expect(startsSoonLabel("2026-11-18T04:00:00Z", "2026-11-18T05:00:00Z", NOW)).toBe("On now");
    expect(startsSoonLabel("2026-11-18T05:00:00Z", "2026-11-18T06:00:00Z", NOW)).toBe("Starts in 30 min");
    expect(startsSoonLabel("2026-11-18T07:00:00Z", "2026-11-18T08:00:00Z", NOW)).toBeNull();
  });
});

describe("grouping by Dhaka day", () => {
  it("groups in the given order and names today and tomorrow", () => {
    const groups = groupByDhakaDay(
      [
        { id: "a", start: "2026-11-18T05:00:00Z" },
        { id: "b", start: "2026-11-18T10:00:00Z" },
        { id: "c", start: "2026-11-18T19:00:00Z" }, // Thu 19 Nov 01:00 Dhaka
        { id: "d", start: "2026-11-22T04:00:00Z" },
      ],
      NOW,
    );
    expect(groups.map((g) => [g.label, g.relative, g.items.map((i) => i.id).join("")])).toEqual([
      ["Wed 18 Nov", "Today", "ab"],
      ["Thu 19 Nov", "Tomorrow", "c"],
      ["Sun 22 Nov", null, "d"],
    ]);
  });
});
