import { index, integer, primaryKey, sqliteTable, text } from "drizzle-orm/sqlite-core";

// Calendar sync (docs/08-database, "Calendar"). Owned by apps/api/src/modules/calendar.

/**
 * One row per person once they open Settings > Calendar. Item switches apply to the
 * calendar link and to Google sync. The link's secret is stored only as a SHA-256 hash.
 */
export const calendarSettings = sqliteTable("calendar_settings", {
  userId: text("user_id").primaryKey(),
  meetings: integer("meetings", { mode: "boolean" }).notNull().default(true),
  cardDeadlines: integer("card_deadlines", { mode: "boolean" }).notNull().default(true),
  logbook: integer("logbook", { mode: "boolean" }).notNull().default(true),
  ledProjects: integer("led_projects", { mode: "boolean" }).notNull().default(false),
  /** Null when there is no link (never created, or the account was deactivated). */
  feedTokenHash: text("feed_token_hash").unique(),
  feedCreatedAt: integer("feed_created_at"),
  /** Written at most every 10 minutes. */
  feedLastFetchedAt: integer("feed_last_fetched_at"),
  updatedAt: integer("updated_at").notNull(),
});

/**
 * Direct Google Calendar sync. The refresh token is AES-GCM encrypted with the
 * CALENDAR_TOKEN_KEY Worker secret and cleared on disconnect.
 */
export const calendarConnections = sqliteTable(
  "calendar_connections",
  {
    userId: text("user_id").primaryKey(),
    provider: text("provider", { enum: ["google"] }).notNull().default("google"),
    status: text("status", { enum: ["connected", "needs_reconnect", "disconnecting", "disconnected"] }).notNull(),
    googleEmail: text("google_email"),
    refreshTokenEnc: text("refresh_token_enc"),
    connectedAt: integer("connected_at"),
    lastSyncedAt: integer("last_synced_at"),
    /** One plain sentence, never a token. */
    lastError: text("last_error"),
    disconnectedAt: integer("disconnected_at"),
    updatedAt: integer("updated_at").notNull(),
  },
  (t) => [index("calendar_connections_status_idx").on(t.status)],
);

/**
 * Sync bookkeeping: which Google event holds which Big Brain item, and a hash of what
 * was last written. A row goes when its Google event is deleted.
 */
export const calendarGoogleEvents = sqliteTable(
  "calendar_google_events",
  {
    userId: text("user_id").notNull(),
    /** "meeting:<id>", "card:<id>" or "logbook". */
    itemId: text("item_id").notNull(),
    googleEventId: text("google_event_id").notNull(),
    hash: text("hash").notNull(),
    syncedAt: integer("synced_at").notNull(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.itemId] })],
);
