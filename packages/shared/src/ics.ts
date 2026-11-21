/*
 * iCalendar (RFC 5545) builders shared by the web app ("Add to calendar" on a
 * meeting) and the API (the per-person calendar feed). Pure string work, cheap
 * enough for the 10 ms CPU budget. Lines end in CRLF and fold at 75 octets.
 */

type DateInput = string | number | Date;

export const ICS_PRODID = "-//Big-Matrix//Big Brain//EN";

/** 20261118T050000Z */
export function icsTimestamp(input: DateInput): string {
  return new Date(input).toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
}

/** Escapes a text value: backslash, semicolon, comma and line breaks. */
export function icsEscape(text: string): string {
  return text.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");
}

/** Folds a content line at 75 octets, continuing with a space (RFC 5545, section 3.1). */
export function icsFold(line: string): string {
  const encoder = new TextEncoder();
  if (encoder.encode(line).length <= 75) return line;
  const parts: string[] = [];
  let current = "";
  let size = 0;
  for (const char of line) {
    const bytes = encoder.encode(char).length;
    const limit = parts.length === 0 ? 75 : 74; // continuation lines start with a space
    if (size + bytes > limit) {
      parts.push(current);
      current = "";
      size = 0;
    }
    current += char;
    size += bytes;
  }
  parts.push(current);
  return parts.join("\r\n ");
}

/** "2026-11-20" to "20261120". */
function icsDate(dayKey: string): string {
  return dayKey.replace(/-/g, "");
}

/** "2026-11-20T23:59" to "20261120T235900". */
function icsLocal(local: string): string {
  return `${local.replace(/-/g, "").replace(":", "")}00`.slice(0, 15);
}

/** The day after a "YYYY-MM-DD" key (all-day events end the next day). */
export function nextDayKey(dayKey: string): string {
  const d = new Date(`${dayKey}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
}

/**
 * When an event happens:
 * - `timed`: instants, written in UTC.
 * - `allDay`: one calendar day ("YYYY-MM-DD"), such as a card's due date.
 * - `local`: wall-clock times in a zone ("YYYY-MM-DDTHH:mm"), optionally repeating.
 */
export type IcsTiming =
  | { type: "timed"; start: DateInput; end: DateInput }
  | { type: "allDay"; date: string }
  | { type: "local"; start: string; end: string; tzid: string; rrule?: string };

export interface IcsEvent {
  /** Stable across updates, so calendars replace the event instead of adding a copy. */
  uid: string;
  summary: string;
  description?: string;
  location?: string | null;
  url?: string | null;
  status?: "CONFIRMED" | "CANCELLED";
  updatedAt?: DateInput;
  timing: IcsTiming;
}

/** The unfolded lines of one VEVENT. */
export function icsEventLines(event: IcsEvent, now: DateInput): string[] {
  const t = event.timing;
  const when =
    t.type === "timed"
      ? [`DTSTART:${icsTimestamp(t.start)}`, `DTEND:${icsTimestamp(t.end)}`]
      : t.type === "allDay"
        ? [`DTSTART;VALUE=DATE:${icsDate(t.date)}`, `DTEND;VALUE=DATE:${icsDate(nextDayKey(t.date))}`]
        : [`DTSTART;TZID=${t.tzid}:${icsLocal(t.start)}`, `DTEND;TZID=${t.tzid}:${icsLocal(t.end)}`, t.rrule ? `RRULE:${t.rrule}` : null];
  return [
    "BEGIN:VEVENT",
    `UID:${event.uid}`,
    `DTSTAMP:${icsTimestamp(now)}`,
    event.updatedAt !== undefined ? `LAST-MODIFIED:${icsTimestamp(event.updatedAt)}` : null,
    ...when,
    `SUMMARY:${icsEscape(event.summary)}`,
    event.location ? `LOCATION:${icsEscape(event.location)}` : null,
    event.description ? `DESCRIPTION:${icsEscape(event.description)}` : null,
    event.url ? `URL:${event.url}` : null,
    `STATUS:${event.status ?? "CONFIRMED"}`,
    t.type === "allDay" ? "TRANSP:TRANSPARENT" : null,
    "END:VEVENT",
  ].filter((line): line is string => line !== null);
}

/** Asia/Dhaka has been UTC+6 all year since 2009, so one STANDARD block describes it. */
export function dhakaVTimezone(): string[] {
  return [
    "BEGIN:VTIMEZONE",
    "TZID:Asia/Dhaka",
    "X-LIC-LOCATION:Asia/Dhaka",
    "BEGIN:STANDARD",
    "TZOFFSETFROM:+0600",
    "TZOFFSETTO:+0600",
    "TZNAME:+06",
    "DTSTART:19700101T000000",
    "END:STANDARD",
    "END:VTIMEZONE",
  ];
}

export interface IcsCalendarOptions {
  /** DTSTAMP. Defaults to the clock. */
  now?: DateInput;
  /** Calendar name shown by Google, Apple Calendar and Outlook (a subscribed feed). */
  name?: string;
  /** Suggested refresh for subscribed feeds, in minutes. */
  refreshMinutes?: number;
}

/** A whole VCALENDAR. Adds the Asia/Dhaka VTIMEZONE when an event uses it. */
export function buildCalendar(events: readonly IcsEvent[], options: IcsCalendarOptions = {}): string {
  const now = options.now ?? Date.now();
  const needsDhaka = events.some((e) => e.timing.type === "local" && e.timing.tzid === "Asia/Dhaka");
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    `PRODID:${ICS_PRODID}`,
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    ...(options.name ? [`X-WR-CALNAME:${icsEscape(options.name)}`, "X-WR-TIMEZONE:Asia/Dhaka"] : []),
    ...(options.refreshMinutes ? [`REFRESH-INTERVAL;VALUE=DURATION:PT${options.refreshMinutes}M`, `X-PUBLISHED-TTL:PT${options.refreshMinutes}M`] : []),
    ...(needsDhaka ? dhakaVTimezone() : []),
    ...events.flatMap((e) => icsEventLines(e, now)),
    "END:VCALENDAR",
  ];
  return `${lines.map(icsFold).join("\r\n")}\r\n`;
}

// ---------- One meeting ("Add to calendar") ----------

/** The meeting fields the builder reads. `Meeting` from @big-brain/types fits. */
export interface IcsMeeting {
  id: string;
  title: string;
  start: string;
  end: string;
  kind: "online" | "in-person";
  place: string | null;
  link: string | null;
  agenda: string;
  status: string;
  organizer: { name: string };
  updatedAt: string;
}

export interface IcsOptions {
  /** DTSTAMP. Defaults to the clock. */
  now?: DateInput;
  /** Link to the meeting in Big Brain. */
  url?: string;
  /** Overrides the UID (the feed uses a key that survives an occurrence being edited). */
  uid?: string;
}

/** A meeting as a calendar event: place or online link, agenda, organiser and a link back. */
export function meetingIcsEvent(meeting: IcsMeeting, options: Pick<IcsOptions, "url" | "uid"> = {}): IcsEvent {
  const online = meeting.kind === "online";
  const location = online ? meeting.link : meeting.place;
  const description = [
    meeting.agenda.trim(),
    online && meeting.link ? `Join: ${meeting.link}` : "",
    `Organiser: ${meeting.organizer.name}`,
    options.url ? `Details: ${options.url}` : "",
  ]
    .filter(Boolean)
    .join("\n\n");
  return {
    uid: options.uid ?? `${meeting.id}@big-brain`,
    summary: meeting.title,
    description,
    location,
    url: online && meeting.link ? meeting.link : options.url,
    status: meeting.status === "cancelled" ? "CANCELLED" : "CONFIRMED",
    updatedAt: meeting.updatedAt,
    timing: { type: "timed", start: meeting.start, end: meeting.end },
  };
}

export function buildIcs(meeting: IcsMeeting, options: IcsOptions = {}): string {
  return buildCalendar([meetingIcsEvent(meeting, options)], { now: options.now });
}

/** "scriptor-weekly-sync-2026-11-18.ics". */
export function icsFileName(title: string, dayKey: string): string {
  const slug = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
  return `${slug || "meeting"}-${dayKey}.ics`;
}
