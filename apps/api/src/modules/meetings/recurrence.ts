import { dhakaDayKey, dhakaToUtc, dhakaWeekday } from "@big-brain/shared";
import type { MeetingRecurrence } from "@big-brain/types";

/*
 * Pure date rules for meetings (feature plan, Meetings): overlap, busy checks and recurrence
 * expansion. Occurrences keep the first meeting's Dhaka wall-clock time and length. Same rules
 * as the api-client mock, so the web app sees the same lists on either API.
 */

const HOUR = 3_600_000;
export const DAY_MS = 24 * HOUR;
const DHAKA_OFFSET = 6 * HOUR;
/** How far repeating meetings are expanded either side of now. */
export const EXPAND_WEEKS = 8;
export const EXPAND_MS = EXPAND_WEEKS * 7 * DAY_MS;

/** True when [aStart, aEnd) and [bStart, bEnd) share any time. Touching ends do not overlap. */
export function overlaps(aStart: number, aEnd: number, bStart: number, bEnd: number): boolean {
  return aStart < bEnd && bStart < aEnd;
}

export interface BusySlot {
  meetingId: string;
  start: number;
  end: number;
  /** People taken up by the slot: the organizer and invitees. */
  personIds: string[];
}

/** People in `personIds` who have another slot overlapping [start, end). One entry per person and slot, in time order. */
export function findConflicts(
  slots: readonly BusySlot[],
  query: { personIds: readonly string[]; start: number; end: number; excludeMeetingId?: string },
): Array<{ personId: string; slot: BusySlot }> {
  const wanted = new Set(query.personIds);
  const out: Array<{ personId: string; slot: BusySlot }> = [];
  for (const slot of slots.slice().sort((a, b) => a.start - b.start)) {
    if (slot.meetingId === query.excludeMeetingId) continue;
    if (!overlaps(slot.start, slot.end, query.start, query.end)) continue;
    for (const personId of slot.personIds) if (wanted.has(personId)) out.push({ personId, slot });
  }
  return out;
}

/** Start and end of the Dhaka week (Sunday 00:00 to next Sunday 00:00) holding `at`. */
export function dhakaWeekBounds(at: number): { start: number; end: number } {
  const [y, m, d] = dhakaDayKey(at).split("-").map(Number) as [number, number, number];
  const start = dhakaToUtc(y, m, d - dhakaWeekday(at)).getTime();
  return { start, end: start + 7 * DAY_MS };
}

/** "2026-11-30" plus `days` (negative goes back). */
export function addDays(dayKey: string, days: number): string {
  const [y, m, d] = dayKey.split("-").map(Number) as [number, number, number];
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

export interface Occurrence {
  /** Dhaka day, "YYYY-MM-DD": the occurrence's key within its series. */
  date: string;
  start: number;
  end: number;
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
 * Occurrences of a repeating meeting that overlap [from, to), in order. Monthly rules on the
 * 29th to 31st fall on the last day of shorter months, and the next month goes back to the original day.
 */
export function expandOccurrences(rule: MeetingRecurrence, first: { start: number; end: number }, window: { from: number; to: number }): Occurrence[] {
  const length = first.end - first.start;
  const local = new Date(first.start + DHAKA_OFFSET);
  const [y, m, d] = [local.getUTCFullYear(), local.getUTCMonth() + 1, local.getUTCDate()];
  const [hh, mm] = [local.getUTCHours(), local.getUTCMinutes()];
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
    if (start.getTime() >= window.to) break;
    if (start.getTime() + length > window.from) out.push({ date, start: start.getTime(), end: start.getTime() + length, index });
  }
  return out;
}

/** The occurrence on a Dhaka day, if the rule has one. */
export function occurrenceOn(rule: MeetingRecurrence, first: { start: number; end: number }, date: string): Occurrence | null {
  const from = dhakaToUtc(...(date.split("-").map(Number) as [number, number, number])).getTime();
  return expandOccurrences(rule, first, { from, to: from + DAY_MS }).find((o) => o.date === date) ?? null;
}
