/**
 * Business rules run in Asia/Dhaka (UTC+6, no daylight saving): Log Book
 * weeks and deadlines, reminders, form field values. Timestamps are stored
 * in UTC.
 *
 * People read dates and times in their own time zone, the "display" zone.
 * It is Dhaka until the app calls setDisplayTimeZone (the web app sets the
 * browser's zone on load; the API keeps Dhaka for emails). Functions named
 * dhaka... always use Dhaka; format... and display... use the display zone.
 */

export const DHAKA_TZ = "Asia/Dhaka";
const DHAKA_OFFSET_MS = 6 * 60 * 60 * 1000;

type DateInput = Date | string | number;

function toDate(input: DateInput): Date {
  return input instanceof Date ? input : new Date(input);
}

function makeFormatters(timeZone: string) {
  return {
    date: new Intl.DateTimeFormat("en-GB", { timeZone, weekday: "short", day: "numeric", month: "short", year: "numeric" }),
    shortDate: new Intl.DateTimeFormat("en-GB", { timeZone, weekday: "short", day: "numeric", month: "short" }),
    clock: new Intl.DateTimeFormat("en-GB", { timeZone, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }),
    day: new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }),
    wall: new Intl.DateTimeFormat("en-GB", {
      timeZone,
      year: "numeric",
      month: "numeric",
      day: "numeric",
      hour: "numeric",
      minute: "numeric",
      second: "numeric",
      hourCycle: "h23",
    }),
  };
}

const dhakaFmt = makeFormatters(DHAKA_TZ);
let displayZone = DHAKA_TZ;
let displayFmt = dhakaFmt;

/** True when the runtime knows this IANA zone ("Europe/London"). */
export function isTimeZone(zone: string): boolean {
  try {
    new Intl.DateTimeFormat("en-GB", { timeZone: zone });
    return true;
  } catch {
    return false;
  }
}

/** The zone of this device, or Dhaka if the runtime cannot say. */
export function deviceTimeZone(): string {
  try {
    const zone = new Intl.DateTimeFormat().resolvedOptions().timeZone;
    return zone && isTimeZone(zone) ? zone : DHAKA_TZ;
  } catch {
    return DHAKA_TZ;
  }
}

/** Sets the zone people read times in. Unknown zones fall back to Dhaka. */
export function setDisplayTimeZone(zone: string | undefined): void {
  const next = zone && isTimeZone(zone) ? zone : DHAKA_TZ;
  if (next === displayZone) return;
  displayZone = next;
  displayFmt = next === DHAKA_TZ ? dhakaFmt : makeFormatters(next);
}

/** The zone people read times in ("Asia/Dhaka" by default). */
export function displayTimeZone(): string {
  return displayZone;
}

/** True when the display zone shows the same wall clock as Dhaka right now. */
export function displayIsDhaka(at: DateInput = Date.now()): boolean {
  return displayZone === DHAKA_TZ || zoneOffsetMs(displayZone, toDate(at).getTime()) === DHAKA_OFFSET_MS;
}

// Short zone names by language: en-GB knows Europe's (GMT, BST, CET, CEST, EET), en-US North America's (EST, PDT),
// en-AU Australia's (AEST), en-IN India's (IST). The first that is a real name, not "GMT+6", wins.
const NAME_LOCALES = ["en-GB", "en-US", "en-AU", "en-IN"] as const;
const OFFSET_ONLY = /^(GMT|UTC)\s*[+\-−]/;
const nameFormatters = new Map<string, Intl.DateTimeFormat>();
const labelCache = new Map<string, string>();
const DHAKA_ZONES = new Set([DHAKA_TZ, "Asia/Dacca"]);

function shortZoneName(zone: string, locale: string, at: Date): string | undefined {
  const key = `${locale}|${zone}`;
  let fmt = nameFormatters.get(key);
  if (!fmt) {
    fmt = new Intl.DateTimeFormat(locale, { timeZone: zone, timeZoneName: "short" });
    nameFormatters.set(key, fmt);
  }
  return fmt.formatToParts(at).find((p) => p.type === "timeZoneName")?.value;
}

/**
 * The short name of a zone at an instant: "BST" for Bangladesh, "CET" or "CEST" for Paris, "EST" for New York,
 * "IST" for India, else the offset ("GMT+4"). British Summer Time is "BST (UK)", so it is never read as Bangladesh.
 */
export function zoneAbbreviation(zone: string, at: DateInput = Date.now()): string {
  const when = toDate(at);
  // Zone names only change on the hour (daylight saving), so one lookup per zone per hour.
  const key = `${zone}|${Math.floor(when.getTime() / 3_600_000)}`;
  const known = labelCache.get(key);
  if (known) return known;
  let label: string;
  if (DHAKA_ZONES.has(zone)) label = "BST";
  else {
    let first: string | undefined;
    label = "";
    for (const locale of NAME_LOCALES) {
      const name = shortZoneName(zone, locale, when);
      first ??= name;
      if (name && !OFFSET_ONLY.test(name)) {
        label = name;
        break;
      }
    }
    if (!label) label = (first ?? zone).replace("−", "-");
    if (label === "BST") label = "BST (UK)";
  }
  if (labelCache.size > 500) labelCache.clear();
  labelCache.set(key, label);
  return label;
}

/** The display zone's short name ("BST", "CET", "EST"), shown after every time so nobody reads it in the wrong zone. */
export function timeZoneLabel(at: DateInput = Date.now()): string {
  return zoneAbbreviation(displayZone, at);
}

/** Whether a time is shown with its zone ("2:05 PM BST", the default) or bare ("2:05 PM"), when the zone is shown beside it. */
export interface TimeFormatOptions {
  zone?: boolean;
}

function parts(fmt: Intl.DateTimeFormat, input: DateInput): Record<string, string> {
  const out: Record<string, string> = {};
  for (const part of fmt.formatToParts(toDate(input))) out[part.type] = part.value;
  // en-GB writes September as "Sept"; the house style is three letters.
  if (out.month) out.month = out.month.slice(0, 3);
  return out;
}

/** Milliseconds the zone's wall clock is ahead of UTC at an instant. */
function zoneOffsetMs(zone: string, at: number): number {
  const fmt = zone === displayZone ? displayFmt.wall : zone === DHAKA_TZ ? dhakaFmt.wall : makeFormatters(zone).wall;
  const p = parts(fmt, at);
  const wall = Date.UTC(Number(p.year), Number(p.month) - 1, Number(p.day), Number(p.hour) % 24, Number(p.minute), Number(p.second));
  return wall - (at - (at % 1000));
}

/** "Thu 20 Nov 2026" in the display zone. */
export function formatDate(input: DateInput): string {
  const p = parts(displayFmt.date, input);
  return `${p.weekday} ${p.day} ${p.month} ${p.year}`;
}

/** "Thu 20 Nov" in the display zone, for dates in the current year. */
export function formatShortDate(input: DateInput): string {
  const p = parts(displayFmt.shortDate, input);
  return `${p.weekday} ${p.day} ${p.month}`;
}

/** "Thu 20 Nov 2026" for a calendar day ("2026-11-20"), whatever the zone. */
export function formatDayKey(dayKey: string): string {
  return formatDayWith(dayKey, true);
}

/** "Thu 20 Nov" for a calendar day ("2026-11-20"), whatever the zone. */
export function formatShortDayKey(dayKey: string): string {
  return formatDayWith(dayKey, false);
}

/** "Thu 20 Nov": the Dhaka calendar day of an instant. For rule days (Log Book weeks, deadlines). */
export function formatShortDhakaDate(input: DateInput): string {
  return formatShortDayKey(dhakaDayKey(input));
}

const utcDate = makeFormatters("UTC");
function formatDayWith(dayKey: string, year: boolean): string {
  const at = Date.parse(`${dayKey.slice(0, 10)}T12:00:00Z`);
  if (Number.isNaN(at)) return dayKey;
  const p = parts(year ? utcDate.date : utcDate.shortDate, at);
  return year ? `${p.weekday} ${p.day} ${p.month} ${p.year}` : `${p.weekday} ${p.day} ${p.month}`;
}

/**
 * "14:05" in Dhaka time, 24-hour. For form field values, comparisons and
 * sums only; people read times with formatTime.
 */
export function formatTime24(input: DateInput): string {
  return dhakaFmt.clock.format(toDate(input));
}

/** "2 PM", "12 PM", "12 AM" for a whole hour, 0 to 24. */
export function formatHour(hour: number): string {
  const h = ((hour % 24) + 24) % 24;
  return `${h % 12 || 12} ${h < 12 ? "AM" : "PM"}`;
}

/** "2:05 PM" for a "14:05" clock value; returns the input unchanged if it is not one. */
export function formatClock(hhmm: string): string {
  const match = /^(\d{1,2}):(\d{2})/.exec(hhmm);
  if (!match) return hhmm;
  const h = Number(match[1]) % 24;
  return `${h % 12 || 12}:${match[2]} ${h < 12 ? "AM" : "PM"}`;
}

/** "2:05 PM BST" in the display zone (12-hour), with the zone's short name; `{ zone: false }` leaves it off. */
export function formatTime(input: DateInput, options: TimeFormatOptions = {}): string {
  const clock = formatClock(displayFmt.clock.format(toDate(input)));
  return options.zone === false ? clock : `${clock} ${timeZoneLabel(input)}`;
}

/** "9:05", "AM" and "BST", for layouts that set the clock, AM/PM and the zone apart. Display zone. */
export function timeParts(input: DateInput): { clock: string; period: string; zone: string } {
  const bare = formatTime(input, { zone: false });
  return { clock: bare.slice(0, -3), period: bare.slice(-2), zone: timeZoneLabel(input) };
}

/**
 * "2:00 to 3:30 PM BST" when both are in the same half of the day,
 * "11:30 AM to 12:30 PM BST" otherwise. Display zone, named once at the end.
 */
export function formatTimeRange(start: DateInput, end: DateInput, options: TimeFormatOptions = {}): string {
  const a = formatTime(start, { zone: false });
  const b = formatTime(end, { zone: false });
  const range = a.slice(-2) === b.slice(-2) ? `${a.slice(0, -3)} to ${b}` : `${a} to ${b}`;
  return options.zone === false ? range : `${range} ${timeZoneLabel(end)}`;
}

/** "Thu 20 Nov 2026, 2:05 PM BST". */
export function formatDateTime(input: DateInput, options: TimeFormatOptions = {}): string {
  return `${formatDate(input)}, ${formatTime(input, options)}`;
}

/** "Just now", "5 min ago", "3 h ago", "Yesterday", else the short date. Display zone. */
export function formatRelative(input: DateInput, now: DateInput = Date.now()): string {
  const diff = toDate(now).getTime() - toDate(input).getTime();
  const minutes = Math.round(diff / 60_000);
  if (minutes < 1) return "Just now";
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (displayDayKey(input) === displayDayKey(now)) return `${hours} h ago`;
  if (displayDayKey(input) === displayDayKey(toDate(now).getTime() - 86_400_000)) return "Yesterday";
  return formatShortDate(input);
}

/** "2026-11-20": the calendar day in Dhaka. For rules (Log Book days, due dates). */
export function dhakaDayKey(input: DateInput): string {
  const shifted = new Date(toDate(input).getTime() + DHAKA_OFFSET_MS);
  return shifted.toISOString().slice(0, 10);
}

/** "2026-11-20": the calendar day in the display zone. For grouping what people see by day. */
export function displayDayKey(input: DateInput): string {
  if (displayZone === DHAKA_TZ) return dhakaDayKey(input);
  return displayFmt.day.format(toDate(input));
}

/** Day of week in Dhaka: 0 Sunday ... 6 Saturday. */
export function dhakaWeekday(input: DateInput): number {
  return new Date(toDate(input).getTime() + DHAKA_OFFSET_MS).getUTCDay();
}

/** UTC instant for a Dhaka wall-clock time. */
export function dhakaToUtc(year: number, month: number, day: number, hour = 0, minute = 0): Date {
  return new Date(Date.UTC(year, month - 1, day, hour, minute) - DHAKA_OFFSET_MS);
}

/** UTC instant for a wall-clock time in the display zone (daylight saving aware). */
export function displayToUtc(year: number, month: number, day: number, hour = 0, minute = 0): Date {
  if (displayZone === DHAKA_TZ) return dhakaToUtc(year, month, day, hour, minute);
  const guess = Date.UTC(year, month - 1, day, hour, minute);
  const first = guess - zoneOffsetMs(displayZone, guess);
  // Check once more at the found instant, in case a daylight saving change lies between.
  return new Date(guess - zoneOffsetMs(displayZone, first));
}

/** The hour, 0 to 23, in the display zone. */
export function displayHour(input: DateInput): number {
  return Number(parts(displayFmt.clock, input).hour) % 24;
}

/** Greeting for the Home page, by the hour in the display zone. */
export function greeting(input: DateInput = Date.now()): string {
  const hour = Number(parts(displayFmt.clock, input).hour);
  if (hour < 12) return "Good morning";
  if (hour < 17) return "Good afternoon";
  return "Good evening";
}
