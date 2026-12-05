import { index, integer, primaryKey, sqliteTable, text } from "drizzle-orm/sqlite-core";
import { id } from "./columns";

// Tables every module uses: files, the audit log, notifications and the outbox.

/** Every R2 object has one row. Access is checked by the owning module (apps/api common/files). */
export const files = sqliteTable("files", {
  id: id(),
  r2Key: text("r2_key").notNull().unique(),
  filename: text("filename").notNull(),
  contentType: text("content_type").notNull(),
  sizeBytes: integer("size_bytes").notNull(),
  sha256: text("sha256"),
  /** Module that decides who may read it: "avatar", "card", "chat", "expense", "fund", "fund_call", "document", "person_file", "library". */
  ownerModule: text("owner_module").notNull(),
  /** Storage bucket holding the object (decision 0018). Only "r2-main" exists today. */
  bucket: text("bucket").notNull().default("r2-main"),
  uploadedBy: text("uploaded_by").notNull(),
  createdAt: integer("created_at").notNull(),
  /** Set by POST /v1/files/:id/confirm once the bytes are in R2. */
  confirmedAt: integer("confirmed_at"),
});

/** Append-only. Never updated or soft-deleted. */
export const auditLog = sqliteTable(
  "audit_log",
  {
    id: id(),
    actorId: text("actor_id").notNull(),
    action: text("action").notNull(),
    targetType: text("target_type").notNull(),
    targetId: text("target_id").notNull(),
    targetLabel: text("target_label").notNull(),
    /** One plain sentence. Never passwords, tokens, codes or salary amounts. */
    details: text("details").notNull(),
    metadata: text("metadata", { mode: "json" }).$type<Record<string, unknown>>(),
    ipAddress: text("ip_address"),
    userAgent: text("user_agent"),
    createdAt: integer("created_at").notNull(),
  },
  (t) => [index("audit_created_idx").on(t.createdAt), index("audit_actor_idx").on(t.actorId), index("audit_target_idx").on(t.targetId)],
);

export const notifications = sqliteTable(
  "notifications",
  {
    id: id(),
    userId: text("user_id").notNull(),
    kind: text("kind").notNull(),
    /** { title, body?, link, actorId? } matching the Notification type in packages/types. */
    payload: text("payload", { mode: "json" }).$type<{ title: string; body?: string; link: string | null; actorId?: string }>().notNull(),
    readAt: integer("read_at"),
    createdAt: integer("created_at").notNull(),
  },
  (t) => [index("notifications_user_idx").on(t.userId, t.createdAt)],
);

/** Only choices that differ from the default are stored. */
export const notificationPreferences = sqliteTable(
  "notification_preferences",
  {
    userId: text("user_id").notNull(),
    event: text("event").notNull(),
    channel: text("channel", { enum: ["inApp", "email", "push"] }).notNull(),
    enabled: integer("enabled", { mode: "boolean" }).notNull(),
    updatedAt: integer("updated_at").notNull(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.event, t.channel] })],
);

export const notificationSettings = sqliteTable("notification_settings", {
  userId: text("user_id").primaryKey(),
  quietStart: text("quiet_start"), // "22:00" Dhaka
  quietEnd: text("quiet_end"),
});

export const pushSubscriptions = sqliteTable("push_subscriptions", {
  id: id(),
  userId: text("user_id").notNull(),
  endpoint: text("endpoint").notNull().unique(),
  p256dh: text("p256dh").notNull(),
  auth: text("auth").notNull(),
  userAgent: text("user_agent"),
  createdAt: integer("created_at").notNull(),
  lastUsedAt: integer("last_used_at"),
  deletedAt: integer("deleted_at"),
});

/** Email and push waiting to be sent by the Dispatcher Durable Object. */
export const outbox = sqliteTable(
  "outbox",
  {
    id: id(),
    channel: text("channel", { enum: ["email", "push"] }).notNull(),
    /** Email address, or a user id for push (every subscription of that person). */
    recipient: text("recipient").notNull(),
    /** Email: { subject, text, html? }. Push: { title, body, url }. */
    payload: text("payload", { mode: "json" }).$type<Record<string, unknown>>().notNull(),
    status: text("status", { enum: ["pending", "sent", "failed"] }).notNull(),
    attempts: integer("attempts").notNull().default(0),
    nextAttemptAt: integer("next_attempt_at").notNull(),
    lastError: text("last_error"),
    createdAt: integer("created_at").notNull(),
    sentAt: integer("sent_at"),
  },
  (t) => [index("outbox_pending_idx").on(t.status, t.nextAttemptAt)],
);

/**
 * Superadmin activity email (feature-plan.md, Notifications). One row per recorded event,
 * read by the hourly and daily digests. Kept 60 days (housekeeping).
 */
export const activityEvents = sqliteTable(
  "activity_events",
  {
    id: id(),
    /** Key from ACTIVITY_EVENTS in @big-brain/shared, such as "projects.card_created". */
    event: text("event").notNull(),
    /** Null for system events (jobs). */
    actorId: text("actor_id"),
    /** One plain sentence without the actor's name: "moved Login page to Done". */
    text: text("text").notNull(),
    /** Where it happened: a project, channel or module name. */
    place: text("place"),
    /** App path, such as "/projects/view/?id=prj_scriptor". */
    link: text("link"),
    /** Set when the daily budget had passed the cutoff: Instant recipients get it in the hourly digest. */
    budgetDeferred: integer("budget_deferred", { mode: "boolean" }).notNull().default(false),
    createdAt: integer("created_at").notNull(),
  },
  (t) => [index("activity_events_created_idx").on(t.createdAt)],
);

/** Only choices that differ from Instant are stored. */
export const activityEmailPrefs = sqliteTable(
  "activity_email_prefs",
  {
    userId: text("user_id").notNull(),
    event: text("event").notNull(),
    mode: text("mode", { enum: ["instant", "hourly", "daily", "off"] }).notNull(),
    updatedAt: integer("updated_at").notNull(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.event] })],
);

/** The end of the period each Superadmin's last digest covered. */
export const activityDigestState = sqliteTable(
  "activity_digest_state",
  {
    userId: text("user_id").notNull(),
    kind: text("kind", { enum: ["hourly", "daily"] }).notNull(),
    coveredUntil: integer("covered_until").notNull(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.kind] })],
);
