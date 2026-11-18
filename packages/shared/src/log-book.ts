import { dhakaDayKey, dhakaToUtc, dhakaWeekday } from "./time";

/**
 * Log Book weeks run Sunday to Thursday in Dhaka. An entry is due by the end
 * of Thursday; anything submitted later is Late. One reminder email goes out
 * on Friday at 10:00 Dhaka for weeks still missing.
 * The CEO is exempt. See docs/01-product/feature-plan.md.
 */

export interface LogWeek {
  /** "2026-11-15": the Sunday that starts the week, in Dhaka. */
  id: string;
  /** UTC instant of Sunday 00:00 Dhaka. */
  start: Date;
  /** UTC instant of Thursday 23:59:59.999 Dhaka. Submissions after this are Late. */
  end: Date;
  /** UTC instant of Friday 10:00 Dhaka, when the reminder goes out. */
  reminderAt: Date;
}

const DAY_MS = 86_400_000;

/** The Log Book week a moment belongs to. Friday and Saturday belong to the week just ended. */
export function logWeekFor(input: Date | string | number): LogWeek {
  const date = input instanceof Date ? input : new Date(input);
  const weekday = dhakaWeekday(date);
  const [y, m, d] = dhakaDayKey(date).split("-").map(Number) as [number, number, number];
  const dayStart = dhakaToUtc(y, m, d);
  const start = new Date(dayStart.getTime() - weekday * DAY_MS);
  return weekFromStart(start);
}

function weekFromStart(start: Date): LogWeek {
  return {
    id: dhakaDayKey(start),
    start,
    end: new Date(start.getTime() + 5 * DAY_MS - 1),
    reminderAt: new Date(start.getTime() + 5 * DAY_MS + 10 * 60 * 60 * 1000),
  };
}

/** The week before or after. */
export function shiftLogWeek(week: LogWeek, by: number): LogWeek {
  return weekFromStart(new Date(week.start.getTime() + by * 7 * DAY_MS));
}

/** True when a submission time is after the end of the week's Thursday. */
export function isLate(week: LogWeek, submittedAt: Date | string | number): boolean {
  const at = submittedAt instanceof Date ? submittedAt : new Date(submittedAt);
  return at.getTime() > week.end.getTime();
}

/** The five working days of a week, as Dhaka day keys (Sun to Thu). */
export function logWeekDays(week: LogWeek): string[] {
  return Array.from({ length: 5 }, (_, i) => dhakaDayKey(week.start.getTime() + i * DAY_MS));
}
