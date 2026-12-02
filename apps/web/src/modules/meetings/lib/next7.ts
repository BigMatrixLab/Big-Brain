import { displayDayBounds } from "./time";

const DAY_MS = 86_400_000;

/** True for `?filter=next7`. */
export function isNext7(raw: string | null): boolean {
  return raw === "next7";
}

/**
 * The Dashboard's Meetings window: from the start of today to seven days from now.
 * Meetings that already ended today are inside it, so the list matches the number.
 */
export function next7Bounds(todayKey: string, nowMs: number): { from: string; to: string } {
  return { from: displayDayBounds(todayKey).from, to: new Date(nowMs + 7 * DAY_MS).toISOString() };
}
