import { describe, expect, it } from "vitest";
import type { CardSummary } from "@big-brain/types";
import { bumpTotal, hasUnloaded, laneRemaining, loadedOffsets, mergePage, shiftTotals } from "./lane-paging";

const card = (id: string, laneId: string) => ({ id, laneId }) as CardSummary;
const board = {
  lanes: [{ id: "a" }, { id: "b" }] as never,
  cards: [card("1", "a"), card("2", "a"), card("3", "b")],
  laneTotals: { a: 5, b: 1 },
};

describe("lane paging", () => {
  it("counts the cards loaded per lane", () => {
    expect(loadedOffsets(board.cards)).toEqual({ a: 2, b: 1 });
  });
  it("knows how many cards are still on the server", () => {
    expect(laneRemaining(board, "a")).toBe(3);
    expect(laneRemaining(board, "b")).toBe(0);
    expect(hasUnloaded(board)).toBe(true);
    expect(hasUnloaded({ ...board, laneTotals: { a: 2, b: 1 } })).toBe(false);
  });
  it("merges a page without duplicating cards and takes the new total", () => {
    const next = mergePage(board, "a", { items: [card("2", "a"), card("4", "a")], total: 6 });
    expect(next.cards.map((c) => c.id)).toEqual(["1", "2", "3", "4"]);
    expect(next.laneTotals.a).toBe(6);
  });
  it("moves a card's count between lanes", () => {
    expect(shiftTotals({ a: 5, b: 1 }, "a", "b")).toEqual({ a: 4, b: 2 });
    expect(shiftTotals({ a: 5 }, "a", "a")).toEqual({ a: 5 });
  });
  it("never goes below zero", () => {
    expect(bumpTotal({ a: 0 }, "a", -1)).toEqual({ a: 0 });
    expect(bumpTotal({ a: 2 }, "a", 1)).toEqual({ a: 3 });
  });
});
