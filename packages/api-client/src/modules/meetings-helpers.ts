import type { MeetingRecurrence } from "@big-brain/types";
import { dhakaDayKey, dhakaToUtc, dhakaWeekday } from "@big-brain/shared";
import { at } from "./meetings-mock-data";

// ---------- Pure helpers (exported for tests) ----------

export type Instant = string | number | Date;

export const HOUR = 3_600_000;
export const DAY_MS = 24 * HOUR;
export const DHAKA_OFFSET = 6 * HOUR;
/** How far repeating meetings are expanded either side of now. */
export const EXPAND_WEEKS = 8;

export function ms(input: Instant): number {
  return input instanceof Date ? input.getTime() : typeof input === "number" ? input : Date.parse(input);
}

/** True when [aStart, aEnd) and [bStart, bEnd) share any time. Touching ends do not overlap. */
export function overlaps(aStart: Instant, aEnd: Instant, bStart: Instant, bEnd: Instant): boolean {
  return ms(aStart) < ms(bEnd) && ms(bStart) < ms(aEnd);
}

export interface BusySlot {
  meetingId: string;
  start: string;
  end: string;
  /** People taken up by the slot: the organiser and invitees. */
  personIds: string[];
}

/**
 * People in `personIds` who have another slot overlapping [start, end).
 * One entry per person and clashing slot, in time order.
 */
export function findConflicts(
  slots: readonly BusySlot[],
  query: { personIds: readonly string[]; start: Instant; end: Instant; excludeMeetingId?: string },
): Array<{ personId: string; slot: BusySlot }> {
  const wanted = new Set(query.personIds);
  const out: Array<{ personId: string; slot: BusySlot }> = [];
  const sorted = slots.slice().sort((a, b) => ms(a.start) - ms(b.start));
  for (const slot of sorted) {
    if (slot.meetingId === query.excludeMeetingId) continue;
    if (!overlaps(slot.start, slot.end, query.start, query.end)) continue;
    for (const personId of slot.personIds) if (wanted.has(personId)) out.push({ personId, slot });
  }
  return out;
}

/** Start and end of the Dhaka week (Sunday 00:00 to next Sunday 00:00) holding `at`. */
export function dhakaWeekBounds(at: Instant): { start: Date; end: Date } {
  const [y, m, d] = dhakaDayKey(new Date(ms(at))).split("-").map(Number) as [number, number, number];
  const weekday = dhakaWeekday(new Date(ms(at)));
  const start = dhakaToUtc(y, m, d - weekday);
  return { start, end: new Date(start.getTime() + 7 * DAY_MS) };
}

/** "2026-11-30" plus `days` (negative goes back). */
export function addDays(dayKey: string, days: number): string {
  const [y, m, d] = dayKey.split("-").map(Number) as [number, number, number];
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

export function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

export interface Occurrence {
  /** Dhaka day, "YYYY-MM-DD": the occurrence's key within its series. */
  date: string;
  start: string;
  end: string;
  /** 0 for the first occurrence. */
  index: number;
}

/** Problems with a rule, phrased as how to fix them. */
export function recurrenceProblem(rule: MeetingRecurrence, firstDay: string): string | undefined {
  if (!["daily", "weekly", "monthly"].includes(rule.frequency)) return "Choose how often it repeats.";
  if (!Number.isInteger(rule.interval) || rule.interval < 1 || rule.interval > 52) return "Repeat every 1 to 52 days, weeks or months.";
  if (rule.count !== null && (!Number.isInteger(rule.count) || rule.count < 2 || rule.count > 200)) return "Repeat 2 to 200 times.";
  if (rule.until !== null && (!/^\d{4}-\d{2}-\d{2}$/.test(rule.until) || rule.until <= firstDay)) return "Choose an end date after the first meeting.";
  if (rule.until !== null && rule.count !== null) return "End the series on a date or after a number of meetings, not both.";
  return undefined;
}

/**
 * Occurrences of a repeating meeting that overlap [from, to), in order. Each
 * keeps the first meeting's Dhaka wall-clock time and length. Monthly rules
 * on the 29th to 31st fall on the last day of shorter months, and the next
 * month goes back to the original day.
 */
export function expandOccurrences(
  rule: MeetingRecurrence,
  first: { start: Instant; end: Instant },
  window: { from: Instant; to: Instant },
): Occurrence[] {
  const startMs = ms(first.start);
  const length = ms(first.end) - startMs;
  const local = new Date(startMs + DHAKA_OFFSET);
  const [y, m, d] = [local.getUTCFullYear(), local.getUTCMonth() + 1, local.getUTCDate()];
  const [hh, mm] = [local.getUTCHours(), local.getUTCMinutes()];
  const from = ms(window.from);
  const to = ms(window.to);
  const out: Occurrence[] = [];

  for (let index = 0; index < 5000; index += 1) {
    if (rule.count !== null && index >= rule.count) break;
    const step = index * rule.interval;
    let start: Date;
    if (rule.frequency === "monthly") {
      const months = m - 1 + step;
      const year = y + Math.floor(months / 12);
      const month = (months % 12) + 1;
      start = dhakaToUtc(year, month, Math.min(d, daysInMonth(year, month)), hh, mm);
    } else {
      start = dhakaToUtc(y, m, d + step * (rule.frequency === "weekly" ? 7 : 1), hh, mm);
    }
    const date = dhakaDayKey(start);
    if (rule.until !== null && date > rule.until) break;
    if (start.getTime() >= to) break;
    if (start.getTime() + length > from) {
      out.push({ date, start: start.toISOString(), end: new Date(start.getTime() + length).toISOString(), index });
    }
  }
  return out;
}

/** The occurrence on a Dhaka day, if the rule has one. */
export function occurrenceOn(rule: MeetingRecurrence, first: { start: Instant; end: Instant }, date: string): Occurrence | null {
  const from = dhakaToUtc(...(date.split("-").map(Number) as [number, number, number]));
  return expandOccurrences(rule, first, { from, to: new Date(from.getTime() + DAY_MS) }).find((o) => o.date === date) ?? null;
}

export const HTTP_URL = /^https:\/\/[^\s/$.?#].[^\s]*$/i;
export const DAY = /^\d{4}-\d{2}-\d{2}$/;
export const OCCURRENCE_ID = /^(.+)__(\d{4}-\d{2}-\d{2})$/;
