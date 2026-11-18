import { describe, expect, it } from "vitest";
import { dhakaToUtc } from "@big-brain/shared";
import { layoutTimeRail, type TimeRailEvent } from "./time-rail";
import { matrixCellLabel } from "./matrix";

const at = (hour: number, minute = 0) => dhakaToUtc(2026, 11, 19, hour, minute);

describe("layoutTimeRail", () => {
  const railStart = at(9).getTime();
  const railEnd = at(17).getTime();
  const events: TimeRailEvent[] = [
    { id: "sync", title: "Lab sync", start: at(14), end: at(15) },
    { id: "standup", title: "Standup", start: at(9, 30), end: at(10) },
    { id: "review", title: "Board review", start: at(12), end: at(13, 30) },
  ];

  it("places events as percentages of the day, in time order", () => {
    const placed = layoutTimeRail(events, railStart, railEnd, null);
    expect(placed.map((p) => p.event.id)).toEqual(["standup", "review", "sync"]);
    expect(placed[0]?.left).toBeCloseTo(6.25);
    expect(placed[1]?.width).toBeCloseTo(18.75);
  });

  it("fades past events and marks the next one", () => {
    const placed = layoutTimeRail(events, railStart, railEnd, at(11).getTime());
    expect(placed.map((p) => [p.event.id, p.past, p.next])).toEqual([
      ["standup", true, false],
      ["review", false, true],
      ["sync", false, false],
    ]);
  });

  it("treats a meeting in progress as next", () => {
    const placed = layoutTimeRail(events, railStart, railEnd, at(12, 30).getTime());
    expect(placed.find((p) => p.next)?.event.id).toBe("review");
  });

  it("clips events that start before the rail", () => {
    const early = layoutTimeRail([{ id: "x", title: "Early", start: at(8), end: at(10) }], railStart, railEnd, null);
    expect(early[0]?.left).toBe(0);
    expect(early[0]?.width).toBeCloseTo(12.5);
  });
});

describe("matrixCellLabel", () => {
  it("names the person, the week in Dhaka and the state", () => {
    expect(matrixCellLabel("Ayesha Rahman", dhakaToUtc(2026, 11, 15), "late")).toBe("Ayesha Rahman, week of Sun 15 Nov: late");
  });
});
