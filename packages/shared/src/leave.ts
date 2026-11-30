/*
 * Leave day counting (docs/01-product/leave-plan.md). One set of rules for the API, the mock
 * and the web form. Days are Dhaka day keys ("2026-11-20"); amounts are integer half days.
 * The work week is Sunday to Thursday; Friday and Saturday are the weekend.
 */

export type LeavePart = "full" | "am" | "pm";
/** Working days skip weekends and company holidays; calendar days count every day (maternity). */
export type LeaveCountMode = "working_days" | "calendar_days";

const DAY_MS = 86_400_000;

function dayMs(day: string): number {
  return Date.parse(`${day}T00:00:00Z`);
}

/** The day key `by` days after (or before, if negative) `day`. */
export function addDayKeys(day: string, by: number): string {
  return new Date(dayMs(day) + by * DAY_MS).toISOString().slice(0, 10);
}

/** Every day from `start` to `end`, inclusive. Empty when `end` is before `start`. */
export function eachDayKey(start: string, end: string): string[] {
  const out: string[] = [];
  for (let ms = dayMs(start); ms <= dayMs(end); ms += DAY_MS) out.push(new Date(ms).toISOString().slice(0, 10));
  return out;
}

/** True for a real date written as YYYY-MM-DD. */
export function isDayKey(day: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(day) && new Date(dayMs(day)).toISOString().slice(0, 10) === day;
}

/** 0 = Sunday to 6 = Saturday, for a Dhaka day key. */
export function dayKeyWeekday(day: string): number {
  return new Date(dayMs(day)).getUTCDay();
}

/** Sunday to Thursday. */
export function isWorkingDay(day: string): boolean {
  return dayKeyWeekday(day) <= 4;
}

/** The leave year (1 January to 31 December, Dhaka) a day belongs to. */
export function leaveYearOf(day: string): number {
  return Number(day.slice(0, 4));
}

export interface LeaveCountInput {
  start: string;
  end: string;
  part?: LeavePart;
  /** Company holidays that apply to the person, as day keys. */
  holidays?: Iterable<string>;
  countMode?: LeaveCountMode;
}

/** Whether a day takes leave from the balance: a working day that is not a holiday, or any day in calendar mode. */
export function countsAsLeaveDay(day: string, holidays: ReadonlySet<string>, countMode: LeaveCountMode): boolean {
  return countMode === "calendar_days" ? true : isWorkingDay(day) && !holidays.has(day);
}

/** The count split by leave year ("2026": 4, "2027": 2), for requests that cross 31 December. */
export function leaveHalfDaysByYear(input: LeaveCountInput): Record<string, number> {
  const holidays = new Set(input.holidays ?? []);
  const mode = input.countMode ?? "working_days";
  const single = input.start === input.end;
  const perDay = single && input.part && input.part !== "full" ? 1 : 2;
  const out: Record<string, number> = {};
  for (const day of eachDayKey(input.start, input.end)) {
    if (!countsAsLeaveDay(day, holidays, mode)) continue;
    const year = String(leaveYearOf(day));
    out[year] = (out[year] ?? 0) + perDay;
  }
  return out;
}

/**
 * Half days a request uses. Full days are 2 half days each. Morning or afternoon applies to a
 * single day only (1 half day); on a longer range the part is ignored (the form never sends it).
 */
export function countLeaveHalfDays(input: LeaveCountInput): number {
  return Object.values(leaveHalfDaysByYear(input)).reduce((sum, n) => sum + n, 0);
}

/** "2 days", "1.5 days", "0.5 day", "1 day". */
export function leaveDaysLabel(halfDays: number): string {
  const days = halfDays / 2;
  const text = Number.isInteger(days) ? String(days) : days.toFixed(1);
  return `${text} ${days === 1 || days === 0.5 ? "day" : "days"}`;
}

/** The refusal for a request that goes over the balance of a limited type. */
export function overBalanceMessage(typeName: string, leftHalfDays: number, askedHalfDays: number): string {
  const left = Math.max(0, leftHalfDays);
  return `You have ${leaveDaysLabel(left)} of ${typeName.toLowerCase()} leave left and this asks for ${leaveDaysLabel(askedHalfDays)}. Ask for fewer days or pick Unpaid.`;
}

/** The five working days (Sunday to Thursday) of the Log Book week that starts on `weekStart`, a Sunday day key. */
export function weekWorkingDays(weekStart: string): string[] {
  return Array.from({ length: 5 }, (_, i) => addDayKeys(weekStart, i));
}
