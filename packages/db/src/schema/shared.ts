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
  /** Module that decides who may read it: "avatar", "card", "chat", "expense", "fund", "document", "person_file". */
  ownerModule: text("owner_module").notNull(),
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

/** Email, push and Google Calendar sync jobs waiting for the Dispatcher Durable Object. */
export const outbox = sqliteTable(
  "outbox",
  {
    id: id(),
    channel: text("channel", { enum: ["email", "push", "calendar"] }).notNull(),
    /** Email address, or a user id for push (every subscription of that person) and calendar. */
    recipient: text("recipient").notNull(),
    /** Email: { subject, text, html? }. Push: { title, body, url }. Calendar: { op: "sync" | "full" | "disconnect" }. */
    payload: text("payload", { mode: "json" }).$type<Record<string, unknown>>().notNull(),
    /** skipped: not sent on purpose (recipient not on MAIL_ALLOWLIST); last_error says why. */
    status: text("status", { enum: ["pending", "sent", "failed", "skipped"] }).notNull(),
    attempts: integer("attempts").notNull().default(0),
    nextAttemptAt: integer("next_attempt_at").notNull(),
    lastError: text("last_error"),
    createdAt: integer("created_at").notNull(),
    sentAt: integer("sent_at"),
  },
  (t) => [index("outbox_pending_idx").on(t.status, t.nextAttemptAt)],
);
