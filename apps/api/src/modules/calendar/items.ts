import type { Db } from "@big-brain/db";
import { dhakaDayKey, meetingIcsEvent, type IcsEvent, type IcsTiming } from "@big-brain/shared";
import type { CalendarItemSettings, Level } from "@big-brain/types";
import { calendarMeetingsFor, type CalendarMeeting } from "../meetings/service";
import { calendarCardsFor, type CalendarCard } from "../projects/service";

/*
 * What one person's calendar holds, built from D1 on demand for the calendar link and
 * for Google sync. Only items the person can already see: meetings they organise or are
 * invited to, cards assigned to them in projects they belong to, and (if they lead a
 * project and turned it on) that project's deadlines. Nothing from Finance or Documents.
 */

const DAY_MS = 86_400_000;
/** Past items kept in the calendar. Upcoming meetings come from the meetings window (8 weeks). */
export const CALENDAR_PAST_MS = 30 * DAY_MS;
export const CALENDAR_AHEAD_MS = 8 * 7 * DAY_MS;
/** A fixed Thursday, so the repeating Log Book event never changes and calendars never rewrite it. */
const LOGBOOK_ANCHOR = "2026-11-19";

export interface CalendarPerson {
  id: string;
  level: Level;
  logbookExempt: boolean;
}

export interface CalendarItem {
  /** "meeting:<key>", "card:<id>" or "logbook". Stable across edits. */
  id: string;
  summary: string;
  description: string;
  location: string | null;
  url: string | null;
  cancelled: boolean;
  updatedAt: number | null;
  timing: IcsTiming;
}

export const DEFAULT_ITEMS: CalendarItemSettings = { meetings: true, cardDeadlines: true, logbook: true, ledProjects: false };

function appLink(appUrl: string, path: string): string {
  return `${appUrl.replace(/\/+$/, "")}${path}`;
}

export function meetingItem(m: CalendarMeeting, appUrl: string): CalendarItem {
  const url = appLink(appUrl, `/meetings/view/?id=${encodeURIComponent(m.id)}`);
  const ev = meetingIcsEvent(
    {
      id: m.key,
      title: m.title,
      start: new Date(m.start).toISOString(),
      end: new Date(m.end).toISOString(),
      kind: m.kind,
      place: m.place,
      link: m.link,
      agenda: m.agenda,
      status: m.cancelled ? "cancelled" : "scheduled",
      organizer: { name: m.organizerName },
      updatedAt: new Date(m.updatedAt).toISOString(),
    },
    { url },
  );
  return {
    id: `meeting:${m.key}`,
    summary: m.cancelled ? `Cancelled: ${m.title}` : m.title,
    description: ev.description ?? "",
    location: ev.location ?? null,
    url: ev.url ?? url,
    cancelled: m.cancelled,
    updatedAt: m.updatedAt,
    timing: ev.timing,
  };
}

export function cardItem(card: CalendarCard, appUrl: string): CalendarItem {
  const url = appLink(appUrl, `/projects/board/?id=${encodeURIComponent(card.projectId)}&card=${encodeURIComponent(card.reference)}`);
  return {
    id: `card:${card.id}`,
    summary: `Due: ${card.reference} ${card.title}`,
    description: `${card.projectName}${card.assigned ? "" : " (a project you lead)"}\n\nOpen the card: ${url}`,
    location: null,
    url,
    cancelled: false,
    updatedAt: card.updatedAt,
    timing: { type: "allDay", date: card.dueOn },
  };
}

export function logbookItem(appUrl: string): CalendarItem {
  const url = appLink(appUrl, "/logbook/");
  return {
    id: "logbook",
    summary: "Log Book due",
    description: `Your weekly Log Book entry is due by Thursday 11:59 PM Dhaka time. Later entries are marked Late.\n\nOpen the Log Book: ${url}`,
    location: null,
    url,
    cancelled: false,
    updatedAt: null,
    timing: { type: "local", start: `${LOGBOOK_ANCHOR}T23:59`, end: `${nextDay(LOGBOOK_ANCHOR)}T00:00`, tzid: "Asia/Dhaka", rrule: "FREQ=WEEKLY;BYDAY=TH" },
  };
}

function nextDay(dayKey: string): string {
  return new Date(Date.parse(`${dayKey}T00:00:00Z`) + DAY_MS).toISOString().slice(0, 10);
}

/** Every item for one person under their switches. About 8 queries. */
export async function collectItems(db: Db, appUrl: string, person: CalendarPerson, items: CalendarItemSettings, nowMs: number): Promise<CalendarItem[]> {
  const out: CalendarItem[] = [];
  if (items.meetings) {
    for (const m of await calendarMeetingsFor(db, person.id, nowMs - CALENDAR_PAST_MS, nowMs + CALENDAR_AHEAD_MS)) out.push(meetingItem(m, appUrl));
  }
  if (items.cardDeadlines || items.ledProjects) {
    const cards = await calendarCardsFor(db, person, dhakaDayKey(nowMs - CALENDAR_PAST_MS), items.ledProjects);
    for (const card of cards) if (card.assigned ? items.cardDeadlines : items.ledProjects) out.push(cardItem(card, appUrl));
  }
  if (items.logbook && !person.logbookExempt) out.push(logbookItem(appUrl));
  return out;
}

export function toIcsEvent(item: CalendarItem): IcsEvent {
  return {
    uid: `${item.id.replace(":", "-")}@big-brain`,
    summary: item.summary,
    description: item.description,
    location: item.location,
    url: item.url,
    status: item.cancelled ? "CANCELLED" : "CONFIRMED",
    ...(item.updatedAt !== null ? { updatedAt: item.updatedAt } : {}),
    timing: item.timing,
  };
}
