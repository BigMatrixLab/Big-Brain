import type { CalendarItemSettings, CalendarLink, CalendarSettings } from "@big-brain/types";
import type { Http } from "../http";
import { conflict, mockRead, mockWrite, nowIso, viewer } from "../mock/transport";

export interface CalendarApi {
  /** Settings > Calendar: item switches, the link's state and the Google connection. */
  settings(): Promise<CalendarSettings>;
  /** Changes item switches. Applies to the calendar link and to Google sync. */
  update(items: Partial<CalendarItemSettings>): Promise<CalendarSettings>;
  /** Creates the calendar link, or replaces it so the old one stops working. The address is returned only here. */
  createLink(): Promise<CalendarLink>;
  /** The address of Google's consent screen. The browser goes there, then back to Settings > Calendar. */
  connectGoogle(): Promise<{ url: string }>;
  /** Removes every event Big Brain added to the Google calendar, then forgets the connection. */
  disconnectGoogle(): Promise<CalendarSettings>;
}

/** "webcal://..." to Google Calendar's "add by URL" screen. */
export function googleCalendarAddUrl(webcalUrl: string): string {
  return `https://calendar.google.com/calendar/r?cid=${encodeURIComponent(webcalUrl)}`;
}

// ---------- Mock ----------

const DEFAULT_ITEMS: CalendarItemSettings = { meetings: true, cardDeadlines: true, logbook: true, ledProjects: false };

interface MockCalendar {
  items: CalendarItemSettings;
  linkCreatedAt: string | null;
}

let store = new Map<string, MockCalendar>();

/** Tests: forget every person's calendar settings. */
export function resetMockCalendar(): void {
  store = new Map();
}

function mine(): MockCalendar {
  const id = viewer().id;
  let entry = store.get(id);
  if (!entry) {
    entry = { items: { ...DEFAULT_ITEMS }, linkCreatedAt: null };
    store.set(id, entry);
  }
  return entry;
}

function snapshot(entry: MockCalendar): CalendarSettings {
  return {
    items: { ...entry.items },
    link: { active: entry.linkCreatedAt !== null, createdAt: entry.linkCreatedAt, lastFetchedAt: null },
    google: { available: false, status: "not_connected", email: null, connectedAt: null, lastSyncedAt: null, problem: null },
  };
}

function randomSecret(): string {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
  return Array.from({ length: 43 }, () => alphabet[Math.floor(Math.random() * alphabet.length)]).join("");
}

export function mockCalendarApi(): CalendarApi {
  return {
    settings: () => mockRead(() => snapshot(mine())),
    update: (items) =>
      mockWrite(() => {
        const entry = mine();
        entry.items = { ...entry.items, ...items };
        return snapshot(entry);
      }),
    createLink: () =>
      mockWrite(() => {
        const entry = mine();
        entry.linkCreatedAt = nowIso();
        const origin = typeof location !== "undefined" ? location.origin : "https://big-brain.example";
        const url = `${origin}/api/v1/calendar/${randomSecret()}.ics`;
        const webcalUrl = url.replace(/^https?:\/\//, "webcal://");
        return { url, webcalUrl, googleUrl: googleCalendarAddUrl(webcalUrl), createdAt: entry.linkCreatedAt };
      }),
    connectGoogle: () => mockWrite(() => conflict("Google Calendar sync is not set up for this Big Brain yet. Ask an admin to set it up.")),
    disconnectGoogle: () => mockWrite(() => snapshot(mine())),
  };
}

// ---------- HTTP ----------

export function httpCalendarApi(http: Http): CalendarApi {
  return {
    settings: () => http.get("/v1/me/calendar"),
    update: (items) => http.patch("/v1/me/calendar", items),
    createLink: () => http.post("/v1/me/calendar/link"),
    connectGoogle: () => http.post("/v1/me/calendar/google/connect"),
    disconnectGoogle: () => http.post("/v1/me/calendar/google/disconnect"),
  };
}
