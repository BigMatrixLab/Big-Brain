import { formatDayKey } from "@big-brain/shared";
import { describe, expect, it } from "vitest";
import { groupEventsByDay } from "./group";

describe("groupEventsByDay", () => {
  it("groups by Dhaka day, not UTC day, keeping the order", () => {
    // 18:30 UTC on 2 Dec is 00:30 on 3 Dec in Dhaka (UTC+6); 17:59 UTC is still 2 Dec, 23:59.
    const events = [
      { id: "a", at: "2026-12-03T10:00:00Z" },
      { id: "b", at: "2026-12-02T18:30:00Z" },
      { id: "c", at: "2026-12-02T17:59:00Z" },
      { id: "d", at: "2026-12-01T03:00:00Z" },
    ];
    const groups = groupEventsByDay(events);
    expect(groups.map((g) => g.day)).toEqual(["2026-12-03", "2026-12-02", "2026-12-01"]);
    expect(groups.map((g) => g.items.map((e) => e.id))).toEqual([["a", "b"], ["c"], ["d"]]);
  });

  it("returns nothing for no events, and day headings read like Thu 3 Dec 2026", () => {
    expect(groupEventsByDay([])).toEqual([]);
    expect(formatDayKey("2026-12-03")).toBe("Thu 3 Dec 2026");
  });
});
