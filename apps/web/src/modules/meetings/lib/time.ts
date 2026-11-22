import { dhakaDayKey, dhakaToUtc, displayDayKey, displayToUtc, formatShortDate, formatTime24, formatTimeRange as sharedTimeRange } from "@big-brain/shared";

type Instant = string | number | Date;

const DAY_MS = 86_400_000;
const DAY = /^(\d{4})-(\d{2})-(\d{2})$/;
const TIME = /^([01]\d|2[0-3]):([0-5]\d)$/;

function ms(input: Instant): number {
  return new Date(input).getTime();
}

/**
 * UTC ISO instant for a Dhaka date ("2026-11-19") and time ("15:30") typed in a form.
 * Returns null when either part is missing or not a real date or time.
 */
export function dhakaInputToIso(date: string, time: string): string | null {
  const d = DAY.exec(date);
  const t = TIME.exec(time);
  if (!d || !t) return null;
  const [year, month, day] = [Number(d[1]), Number(d[2]), Number(d[3])];
  const probe = new Date(Date.UTC(year, month - 1, day));
  if (probe.getUTCMonth() !== month - 1 || probe.getUTCDate() !== day) return null;
  return dhakaToUtc(year, month, day, Number(t[1]), Number(t[2])).toISOString();
}

/** The Dhaka date ("YYYY-MM-DD") and time ("HH:MM") of an instant, for form fields. */
export function isoToDhakaInputs(input: Instant): { date: string; time: string } {
  return { date: dhakaDayKey(input), time: formatTime24(input) };
}

/** UTC bounds of a Dhaka calendar day: [00:00, next day 00:00). */
export function dhakaDayBounds(dayKey: string): { from: string; to: string } {
  const from = dhakaInputToIso(dayKey, "00:00");
  if (!from) throw new Error(`Not a day: ${dayKey}`);
  return { from, to: new Date(Date.parse(from) + DAY_MS).toISOString() };
}

/** UTC bounds of a calendar day in the zone people read times in: [00:00, next day 00:00). */
export function displayDayBounds(dayKey: string): { from: string; to: string } {
  const d = DAY.exec(dayKey);
  if (!d) throw new Error(`Not a day: ${dayKey}`);
  const [year, month, day] = [Number(d[1]), Number(d[2]), Number(d[3])];
  const next = new Date(Date.UTC(year, month - 1, day + 1));
  return {
    from: displayToUtc(year, month, day).toISOString(),
    to: displayToUtc(next.getUTCFullYear(), next.getUTCMonth() + 1, next.getUTCDate()).toISOString(),
  };
}

/** "11:00 AM to 12:30 PM", "2:00 to 3:30 PM". */
export function formatTimeRange(start: Instant, end: Instant): string {
  return sharedTimeRange(start, end);
}

/** "15 min", "1 h", "1 h 30 min". */
export function formatDuration(start: Instant, end: Instant): string {
  const minutes = Math.max(0, Math.round((ms(end) - ms(start)) / 60_000));
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (h === 0) return `${m} min`;
  return m === 0 ? `${h} h` : `${h} h ${m} min`;
}

/** "HH:MM" plus `minutes`, capped at 23:59. Suggests an end time from the start. */
export function addMinutesToTime(time: string, minutes: number): string {
  const t = TIME.exec(time);
  if (!t) return "";
  const total = Math.min(Number(t[1]) * 60 + Number(t[2]) + minutes, 23 * 60 + 59);
  return `${String(Math.floor(total / 60)).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`;
}

/** The end "HH:MM" of something minutes long starting at 	ime; "" when it would pass midnight or the start is not a time. */
export function endAfter(time: string, minutes: number): string {
  const t = TIME.exec(time);
  if (!t) return "";
  const total = Number(t[1]) * 60 + Number(t[2]) + minutes;
  if (total > 23 * 60 + 59) return "";
  return `${String(Math.floor(total / 60)).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`;
}

/** Minutes from one "HH:MM" to another on the same day; null if either is not a time. */
export function minutesBetween(start: string, end: string): number | null {
  const a = TIME.exec(start);
  const b = TIME.exec(end);
  if (!a || !b) return null;
  return Number(b[1]) * 60 + Number(b[2]) - (Number(a[1]) * 60 + Number(a[2]));
}

export interface DayGroup<T> {
  dayKey: string;
  /** "Thu 19 Nov". */
  label: string;
  /** "Today", "Tomorrow" or "Yesterday", when it applies. */
  relative: string | null;
  items: T[];
}

/** Groups meetings by their Dhaka start day, keeping the order they came in. */
export function groupByDhakaDay<T extends { start: string }>(items: readonly T[], now: Instant): DayGroup<T>[] {
  const today = displayDayKey(now);
  const tomorrow = displayDayKey(ms(now) + DAY_MS);
  const yesterday = displayDayKey(ms(now) - DAY_MS);
  const groups: DayGroup<T>[] = [];
  for (const item of items) {
    const key = displayDayKey(item.start);
    let group = groups.find((g) => g.dayKey === key);
    if (!group) {
      const relative = key === today ? "Today" : key === tomorrow ? "Tomorrow" : key === yesterday ? "Yesterday" : null;
      group = { dayKey: key, label: formatShortDate(item.start), relative, items: [] };
      groups.push(group);
    }
    group.items.push(item);
  }
  return groups;
}

/** "On now", "Starts in 25 min", or null when it is more than an hour away or over. */
export function startsSoonLabel(start: Instant, end: Instant, now: Instant): string | null {
  const n = ms(now);
  if (ms(start) <= n && n < ms(end)) return "On now";
  const minutes = Math.round((ms(start) - n) / 60_000);
  if (minutes > 0 && minutes <= 60) return `Starts in ${minutes} min`;
  return null;
}

/** True when a due date ("YYYY-MM-DD") is before `today` in Dhaka. */
export function isOverdueDay(dueDate: string, today: string): boolean {
  return dueDate < today;
}
