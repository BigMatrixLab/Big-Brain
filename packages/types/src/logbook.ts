// Types for the logbook module. The Log Book pages add to these.

/**
 * A Log Book week (Sunday to Thursday, Dhaka) as the API sends it.
 * Use `logWeekFor`, `logWeekNumber` and friends in @big-brain/shared for the date rules.
 */
export interface LogBookWeek {
  /** "2026-11-15": the Dhaka date of the Sunday that starts the week. */
  weekId: string;
  /** UTC ISO instant of Sunday 00:00 Dhaka. */
  start: string;
  /** UTC ISO instant of the end of Thursday (23:59:59.999 Dhaka). Entries after it are Late. */
  end: string;
}
