import type { Board, CardSummary, LaneCardsPage } from "@big-brain/types";

/** Cards each lane loads first. */
export const PER_LANE = 5;
/** Cards each "Load more" adds to a lane. */
export const MORE_PER_LANE = 10;

/** How many of each lane's cards the server has handed over, counted from a board straight from the API. */
export function loadedOffsets(cards: readonly CardSummary[]): Record<string, number> {
  const out: Record<string, number> = {};
  for (const c of cards) out[c.laneId] = (out[c.laneId] ?? 0) + 1;
  return out;
}

/** Open cards in the lane in all, loaded or not. */
export function laneTotal(board: Pick<Board, "laneTotals" | "cards">, laneId: string): number {
  return board.laneTotals[laneId] ?? board.cards.filter((c) => c.laneId === laneId).length;
}

/** Cards still on the server for this lane. */
export function laneRemaining(board: Pick<Board, "laneTotals" | "cards">, laneId: string): number {
  const loaded = board.cards.filter((c) => c.laneId === laneId).length;
  return Math.max(0, laneTotal(board, laneId) - loaded);
}

/** True when any lane has cards that are not loaded. */
export function hasUnloaded(board: Pick<Board, "laneTotals" | "lanes" | "cards">): boolean {
  return board.lanes.some((l) => laneRemaining(board, l.id) > 0);
}

/** Adds a fetched page to the board: skips cards already there (the same card may arrive twice) and takes the lane's new total. */
export function mergePage<B extends Pick<Board, "cards" | "laneTotals">>(board: B, laneId: string, page: LaneCardsPage): B {
  const have = new Set(board.cards.map((c) => c.id));
  const fresh = page.items.filter((c) => !have.has(c.id));
  return { ...board, cards: [...board.cards, ...fresh], laneTotals: { ...board.laneTotals, [laneId]: page.total } };
}

/** A card moved from one lane to another: the lane totals follow. */
export function shiftTotals(totals: Record<string, number>, fromLaneId: string, toLaneId: string): Record<string, number> {
  if (fromLaneId === toLaneId) return totals;
  return { ...totals, [fromLaneId]: Math.max(0, (totals[fromLaneId] ?? 0) - 1), [toLaneId]: (totals[toLaneId] ?? 0) + 1 };
}

/** Adds `by` (negative to remove) to one lane's total. */
export function bumpTotal(totals: Record<string, number>, laneId: string, by: number): Record<string, number> {
  return { ...totals, [laneId]: Math.max(0, (totals[laneId] ?? 0) + by) };
}
