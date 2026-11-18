import { describe, expect, it } from "vitest";
import { compareSortValues, nextSort, sortRows, summariseSelection, toggleAll, toggleOne } from "./table-sort";

describe("compareSortValues", () => {
  it("orders numbers and text", () => {
    expect(compareSortValues(2, 10)).toBeLessThan(0);
    expect(compareSortValues("Nadia", "ayesha")).toBeGreaterThan(0);
    expect(compareSortValues("Week 2", "Week 10")).toBeLessThan(0);
  });

  it("orders dates by time", () => {
    expect(compareSortValues(new Date("2026-11-01"), new Date("2026-10-01"))).toBeGreaterThan(0);
  });

  it("keeps empty values last in both directions", () => {
    expect(compareSortValues(null, 5, "ascending")).toBeGreaterThan(0);
    expect(compareSortValues(null, 5, "descending")).toBeGreaterThan(0);
    expect(compareSortValues(5, undefined, "descending")).toBeLessThan(0);
    expect(compareSortValues(Number.NaN, 1)).toBeGreaterThan(0);
  });
});

describe("sortRows", () => {
  const rows = [
    { name: "Farhan", poisha: 4_850_000 },
    { name: "Ayesha", poisha: 320_000 },
    { name: "Nadia", poisha: 6_200_000 },
    { name: "Misbah", poisha: 320_000 },
  ];

  it("sorts integer poisha descending", () => {
    expect(sortRows(rows, (r) => r.poisha, "descending").map((r) => r.name)).toEqual(["Nadia", "Farhan", "Ayesha", "Misbah"]);
  });

  it("is stable for equal values", () => {
    expect(sortRows(rows, (r) => r.poisha, "ascending").map((r) => r.name)).toEqual(["Ayesha", "Misbah", "Farhan", "Nadia"]);
  });

  it("returns a copy and leaves the input alone", () => {
    const sorted = sortRows(rows, (r) => r.name, "ascending");
    expect(sorted).not.toBe(rows);
    expect(rows[0]?.name).toBe("Farhan");
  });
});

describe("nextSort", () => {
  it("starts a new column in its first direction", () => {
    expect(nextSort(null, "amount", "descending")).toEqual({ columnId: "amount", direction: "descending" });
    expect(nextSort({ columnId: "amount", direction: "descending" }, "name")).toEqual({ columnId: "name", direction: "ascending" });
  });

  it("flips the active column", () => {
    expect(nextSort({ columnId: "amount", direction: "descending" }, "amount", "descending")).toEqual({
      columnId: "amount",
      direction: "ascending",
    });
  });
});

describe("selection", () => {
  const ids = ["a", "b", "c"];

  it("summarises none, some and all", () => {
    expect(summariseSelection(ids, new Set())).toBe("none");
    expect(summariseSelection(ids, new Set(["b"]))).toBe("some");
    expect(summariseSelection(ids, new Set(ids))).toBe("all");
    expect(summariseSelection([], new Set(["a"]))).toBe("none");
  });

  it("select all adds every visible row, then clears them", () => {
    const all = toggleAll(ids, new Set(["b", "z"]));
    expect([...all].sort()).toEqual(["a", "b", "c", "z"]);
    expect([...toggleAll(ids, all)]).toEqual(["z"]);
  });

  it("toggles one row", () => {
    expect([...toggleOne("a", new Set())]).toEqual(["a"]);
    expect([...toggleOne("a", new Set(["a"]))]).toEqual([]);
  });
});
