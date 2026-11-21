import { schema, type Db } from "@big-brain/db";
import type { CalendarItemSettings, CalendarLink, CalendarSettings, GoogleCalendarStatus } from "@big-brain/types";
import { eq } from "drizzle-orm";
import type { Env } from "../../env";
import { DEFAULT_ITEMS } from "./items";

export type SettingsRow = typeof schema.calendarSettings.$inferSelect;
export type ConnectionRow = typeof schema.calendarConnections.$inferSelect;

/** Direct sync is on only when the owner flipped the flag and set all three secrets. */
export function googleConfigured(env: Env): boolean {
  return env.GOOGLE_CALENDAR_ENABLED === "true" && Boolean(env.GOOGLE_OAUTH_CLIENT_ID && env.GOOGLE_OAUTH_CLIENT_SECRET && env.CALENDAR_TOKEN_KEY);
}

/** The public origin feed links and Google redirects use. */
export function publicOrigin(env: Env, fallback: string): string {
  try {
    return new URL(env.APP_URL).origin;
  } catch {
    return fallback;
  }
}

export function itemsOf(row: SettingsRow | undefined): CalendarItemSettings {
  if (!row) return { ...DEFAULT_ITEMS };
  return { meetings: row.meetings, cardDeadlines: row.cardDeadlines, logbook: row.logbook, ledProjects: row.ledProjects };
}

export async function loadSettingsRow(db: Db, userId: string): Promise<SettingsRow | undefined> {
  return db.select().from(schema.calendarSettings).where(eq(schema.calendarSettings.userId, userId)).get();
}

export async function loadConnection(db: Db, userId: string): Promise<ConnectionRow | undefined> {
  return db.select().from(schema.calendarConnections).where(eq(schema.calendarConnections.userId, userId)).get();
}

const iso = (ms: number | null | undefined) => (ms ? new Date(ms).toISOString() : null);

function googleStatus(row: ConnectionRow | undefined): GoogleCalendarStatus {
  if (!row || row.status === "disconnected") return "not_connected";
  return row.status;
}

export function toSettings(env: Env, row: SettingsRow | undefined, connection: ConnectionRow | undefined): CalendarSettings {
  const status = googleStatus(connection);
  return {
    items: itemsOf(row),
    link: { active: Boolean(row?.feedTokenHash), createdAt: iso(row?.feedCreatedAt), lastFetchedAt: iso(row?.feedLastFetchedAt) },
    google: {
      available: googleConfigured(env),
      status,
      email: status === "not_connected" ? null : (connection?.googleEmail ?? null),
      connectedAt: status === "not_connected" ? null : iso(connection?.connectedAt),
      lastSyncedAt: status === "not_connected" ? null : iso(connection?.lastSyncedAt),
      problem: status === "needs_reconnect" ? (connection?.lastError ?? "Google stopped accepting Big Brain's access. Connect again.") : null,
    },
  };
}

/** The three forms of a feed address: https, webcal and Google Calendar's "add by URL" screen. */
export function feedLink(origin: string, token: string, createdAt: number): CalendarLink {
  const url = `${origin}/api/v1/calendar/${token}.ics`;
  const webcalUrl = url.replace(/^https?:\/\//, "webcal://");
  return {
    url,
    webcalUrl,
    googleUrl: `https://calendar.google.com/calendar/r?cid=${encodeURIComponent(webcalUrl)}`,
    createdAt: new Date(createdAt).toISOString(),
  };
}
