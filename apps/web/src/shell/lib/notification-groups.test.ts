import { describe, expect, it } from "vitest";
import { groupByDay, splitActor } from "./notification-groups";

describe("groupByDay", () => {
  // Wed 18 Nov 2026, 10:30 Dhaka.
  const now = Date.parse("2026-11-18T04:30:00Z");

  it("labels Dhaka days as Today, Yesterday, then dates", () => {
    const groups = groupByDay(
      [
        { id: "a", createdAt: "2026-11-18T04:00:00Z" },
        { id: "b", createdAt: "2026-11-17T18:30:00Z" }, // Wed 00:30 Dhaka: still today
        { id: "c", createdAt: "2026-11-17T17:00:00Z" }, // Tue 23:00 Dhaka
        { id: "d", createdAt: "2026-11-15T09:00:00Z" },
        { id: "e", createdAt: "2025-12-30T09:00:00Z" },
      ],
      now,
    );
    expect(groups.map((g) => [g.label, g.items.map((i) => i.id).join("")])).toEqual([
      ["Today", "ab"],
      ["Yesterday", "c"],
      ["Sun 15 Nov", "d"],
      ["Tue 30 Dec 2025", "e"],
    ]);
  });

  it("returns nothing for no items", () => {
    expect(groupByDay([], now)).toEqual([]);
  });
});

describe("splitActor", () => {
  it("separates the actor's name when the sentence starts with it", () => {
    expect(splitActor("Nadia Karim mentioned you", "Nadia Karim")).toEqual({ actor: "Nadia Karim", rest: " mentioned you" });
    expect(splitActor("Your log is missing", undefined)).toEqual({ actor: null, rest: "Your log is missing" });
  });
});
