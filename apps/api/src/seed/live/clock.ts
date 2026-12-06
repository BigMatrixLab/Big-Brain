import { dhakaDayKey } from "@big-brain/shared";
import type { SeedContext } from "../types";

export const HOUR = 3_600_000;
export const DAY = 86_400_000;

/**
 * Dates for the live demo data, counted from the real clock at seed time (not FIXTURE_NOW),
 * so "today", "this week" and "due tomorrow" are true whenever the data is loaded.
 */
export function clock(ctx: SeedContext) {
  /** Dhaka calendar day, `offset` days from today: "2026-12-08". */
  const dayKey = (offset: number): string => dhakaDayKey(ctx.now + offset * DAY);
  /** Unix ms of a Dhaka wall-clock time on that day: at(1, "15:00") is tomorrow 3 pm Dhaka. */
  const at = (offset: number, hhmm: string): number => Date.parse(`${dayKey(offset)}T${hhmm}:00+06:00`);
  /** Unix ms, `hours` before now. */
  const ago = (hours: number): number => ctx.now - hours * HOUR;
  /** The offset moved forward to a working day: Friday and Saturday are the weekend in Bangladesh (Sunday to Thursday are working days). */
  const workday = (offset: number): number => {
    const weekday = new Date(`${dayKey(offset)}T00:00:00Z`).getUTCDay();
    return weekday === 5 ? offset + 2 : weekday === 6 ? offset + 1 : offset;
  };
  /** The offset moved back to a working day, for things that already happened. */
  const workdayBefore = (offset: number): number => {
    const weekday = new Date(`${dayKey(offset)}T00:00:00Z`).getUTCDay();
    return weekday === 5 ? offset - 1 : weekday === 6 ? offset - 2 : offset;
  };
  return { dayKey, at, ago, workday, workdayBefore };
}

export type Clock = ReturnType<typeof clock>;
