import type { Meeting } from "@big-brain/types";

/*
 * Builds an iCalendar (RFC 5545) file for one meeting in the browser, so
 * "Add to calendar" works with Google Calendar, Outlook and Apple Calendar.
 * Times are written in UTC; calendar apps show them in the person's zone.
 */

export type IcsMeeting = Pick<
  Meeting,
  "id" | "title" | "start" | "end" | "kind" | "place" | "link" | "agenda" | "status" | "organizer" | "updatedAt"
>;

/** 20261118T050000Z */
export function icsTimestamp(input: string | number | Date): string {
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

export interface IcsOptions {
  /** DTSTAMP. Defaults to the clock. */
  now?: string | number | Date;
  /** Link to the meeting in Big-Matrix Ops. */
  url?: string;
}

export function buildIcs(meeting: IcsMeeting, options: IcsOptions = {}): string {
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
  const url = online && meeting.link ? meeting.link : options.url;
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Big-Matrix//Big-Matrix Ops//EN",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    "BEGIN:VEVENT",
    `UID:${meeting.id}@big-brain`,
    `DTSTAMP:${icsTimestamp(options.now ?? Date.now())}`,
    `LAST-MODIFIED:${icsTimestamp(meeting.updatedAt)}`,
    `DTSTART:${icsTimestamp(meeting.start)}`,
    `DTEND:${icsTimestamp(meeting.end)}`,
    `SUMMARY:${icsEscape(meeting.title)}`,
    location ? `LOCATION:${icsEscape(location)}` : null,
    `DESCRIPTION:${icsEscape(description)}`,
    url ? `URL:${url}` : null,
    `STATUS:${meeting.status === "cancelled" ? "CANCELLED" : "CONFIRMED"}`,
    "END:VEVENT",
    "END:VCALENDAR",
  ].filter((line): line is string => line !== null);
  return `${lines.map(icsFold).join("\r\n")}\r\n`;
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
