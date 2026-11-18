/**
 * Business rules run in Asia/Dhaka (UTC+6, no daylight saving). Timestamps
 * are stored in UTC; these helpers convert for display and for rules.
 */

export const DHAKA_TZ = "Asia/Dhaka";
const DHAKA_OFFSET_MS = 6 * 60 * 60 * 1000;

type DateInput = Date | string | number;

function toDate(input: DateInput): Date {
  return input instanceof Date ? input : new Date(input);
}

const dateFmt = new Intl.DateTimeFormat("en-GB", {
  timeZone: DHAKA_TZ,
  weekday: "short",
  day: "numeric",
  month: "short",
  year: "numeric",
});
const shortDateFmt = new Intl.DateTimeFormat("en-GB", {
  timeZone: DHAKA_TZ,
  weekday: "short",
  day: "numeric",
  month: "short",
});
const timeFmt = new Intl.DateTimeFormat("en-GB", {
  timeZone: DHAKA_TZ,
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
});

function parts(fmt: Intl.DateTimeFormat, input: DateInput): Record<string, string> {
  const out: Record<string, string> = {};
  for (const part of fmt.formatToParts(toDate(input))) out[part.type] = part.value;
  // en-GB writes September as "Sept"; the house style is three letters.
  if (out.month) out.month = out.month.slice(0, 3);
  return out;
}

/** "Thu 20 Nov 2026" in Dhaka time. */
export function formatDate(input: DateInput): string {
  const p = parts(dateFmt, input);
  return `${p.weekday} ${p.day} ${p.month} ${p.year}`;
}

/** "Thu 20 Nov" in Dhaka time, for dates in the current year. */
export function formatShortDate(input: DateInput): string {
  const p = parts(shortDateFmt, input);
  return `${p.weekday} ${p.day} ${p.month}`;
}

/** "14:05" in Dhaka time (24-hour). */
export function formatTime(input: DateInput): string {
  return timeFmt.format(toDate(input));
}

/** "Thu 20 Nov 2026, 14:05". */
export function formatDateTime(input: DateInput): string {
  return `${formatDate(input)}, ${formatTime(input)}`;
}

/** "Just now", "5 min ago", "3 h ago", "Yesterday", else the short date. */
export function formatRelative(input: DateInput, now: DateInput = Date.now()): string {
  const diff = toDate(now).getTime() - toDate(input).getTime();
  const minutes = Math.round(diff / 60_000);
  if (minutes < 1) return "Just now";
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (dhakaDayKey(input) === dhakaDayKey(now)) return `${hours} h ago`;
  if (dhakaDayKey(input) === dhakaDayKey(toDate(now).getTime() - 86_400_000)) return "Yesterday";
  return formatShortDate(input);
}

/** "2026-11-20": the calendar day in Dhaka. */
export function dhakaDayKey(input: DateInput): string {
  const shifted = new Date(toDate(input).getTime() + DHAKA_OFFSET_MS);
  return shifted.toISOString().slice(0, 10);
}

/** Day of week in Dhaka: 0 Sunday ... 6 Saturday. */
export function dhakaWeekday(input: DateInput): number {
  return new Date(toDate(input).getTime() + DHAKA_OFFSET_MS).getUTCDay();
}

/** UTC instant for a Dhaka wall-clock time. */
export function dhakaToUtc(year: number, month: number, day: number, hour = 0, minute = 0): Date {
  return new Date(Date.UTC(year, month - 1, day, hour, minute) - DHAKA_OFFSET_MS);
}

/** Greeting for the Home page, by Dhaka hour. */
export function greeting(input: DateInput = Date.now()): string {
  const hour = Number(parts(timeFmt, input).hour);
  if (hour < 12) return "Good morning";
  if (hour < 17) return "Good afternoon";
  return "Good evening";
}
