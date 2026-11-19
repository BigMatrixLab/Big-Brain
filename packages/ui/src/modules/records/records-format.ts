import { dhakaDayKey, formatShortDayKey, formatTaka, logWeekDays, type LogWeek } from "@big-brain/shared";

/**
 * Pure helpers for the Log Book, Finance and Document Hub pieces.
 * Everything that mentions a day is computed in Dhaka time.
 */

type DateInput = Date | string | number;

const DAY_MS = 86_400_000;

/** Noon Dhaka on a day key, so formatting never slips to the next or previous day. */
function dayKeyInstant(dayKey: string): Date {
  return new Date(`${dayKey}T12:00:00+06:00`);
}

/** "Sun" and "16 Nov" for a Dhaka day key such as "2026-11-16". */
export function dayParts(dayKey: string): { weekday: string; date: string } {
  const [weekday = "", day = "", month = ""] = formatShortDayKey(dayKey).split(" ");
  return { weekday, date: `${day} ${month}` };
}

/** ISO week number of a Log Book week (the week of its Monday): "Week 47". */
export function logWeekNumber(week: LogWeek): number {
  const monday = dayKeyInstant(logWeekDays(week)[1] ?? week.id);
  const utc = new Date(Date.UTC(monday.getUTCFullYear(), monday.getUTCMonth(), monday.getUTCDate()));
  // Thursday of the same ISO week decides the year.
  utc.setUTCDate(utc.getUTCDate() + 3);
  const yearStart = new Date(Date.UTC(utc.getUTCFullYear(), 0, 1));
  return Math.ceil(((utc.getTime() - yearStart.getTime()) / DAY_MS + 1) / 7);
}

/** "Sun 15 Nov to Thu 19 Nov". */
export function logWeekLabel(week: LogWeek): string {
  const days = logWeekDays(week);
  return `${formatShortDayKey(days[0] ?? week.id)} to ${formatShortDayKey(days[4] ?? week.id)}`;
}

/** "15 to 19 Nov", or "29 Nov to 3 Dec" when the week spans two months. */
export function logWeekRange(week: LogWeek): string {
  const days = logWeekDays(week);
  const first = dayParts(days[0] ?? week.id).date;
  const last = dayParts(days[4] ?? week.id).date;
  const [firstDay, firstMonth] = first.split(" ");
  const [, lastMonth] = last.split(" ");
  return firstMonth === lastMonth ? `${firstDay} to ${last}` : `${first} to ${last}`;
}

export type LogDayState = "logged" | "today" | "future" | "empty" | "missing";

export interface LogDay {
  /** Dhaka day key, "2026-11-16". */
  key: string;
  weekday: string;
  date: string;
  state: LogDayState;
  isToday: boolean;
  /** Thursday of a week that is still open and not yet submitted. */
  isDeadline: boolean;
}

export interface LogDayOptions {
  now: DateInput;
  /** Day keys that have at least one line. */
  loggedDays?: readonly string[];
  /** The week's log is submitted (on time or late). */
  submitted?: boolean;
}

/**
 * The five days of a Log Book week with their state. A past week that was
 * never submitted shows its empty days as missing; today wins over logged.
 */
export function logWeekDayStates(week: LogWeek, { now, loggedDays = [], submitted = false }: LogDayOptions): LogDay[] {
  const nowDate = now instanceof Date ? now : new Date(now);
  const todayKey = dhakaDayKey(nowDate);
  const weekOver = nowDate.getTime() > week.end.getTime();
  const logged = new Set(loggedDays);
  return logWeekDays(week).map((key, index) => {
    const isToday = key === todayKey;
    const isFuture = key > todayKey;
    let state: LogDayState;
    if (isToday) state = "today";
    else if (logged.has(key)) state = "logged";
    else if (isFuture) state = "future";
    else if (weekOver && !submitted) state = "missing";
    else state = "empty";
    const { weekday, date } = dayParts(key);
    return { key, weekday, date, state, isToday, isDeadline: index === 4 && !submitted && !weekOver };
  });
}

/** Taka with lakh grouping, showing poisha only when there are any, so nothing is rounded silently. */
export function formatTakaExact(poisha: number): string {
  return formatTaka(poisha, { decimals: poisha % 100 !== 0 });
}

/** "October 2026" for a month key "2026-10". */
export function formatMonth(monthKey: string): string {
  const [year = "", month = "1"] = monthKey.split("-");
  const name = new Intl.DateTimeFormat("en-GB", { month: "long", timeZone: "UTC" }).format(
    new Date(Date.UTC(Number(year), Number(month) - 1, 1)),
  );
  return `${name} ${year}`;
}

/** Splits a line at the caret for Enter: the text before stays, the rest starts the new line. */
export function splitLine(text: string, caret: number): [string, string] {
  const at = Math.max(0, Math.min(caret, text.length));
  return [text.slice(0, at).trimEnd(), text.slice(at).trimStart()];
}
