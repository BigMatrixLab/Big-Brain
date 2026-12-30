import { sql } from "drizzle-orm";
import { index, integer, primaryKey, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";
import { id } from "./columns";

// Tables for the chat module (docs/08-database/README.md, "Chat"). Owned by apps/api/src/modules/chat.
// Messages, edits, reactions and pins are not here: they live in each conversation's Durable Object.

export const conversations = sqliteTable(
  "conversations",
  {
    id: id(),
    kind: text("kind", { enum: ["project", "company", "private", "dm"] }).notNull(),
    projectId: text("project_id"),
    entityId: text("entity_id"),
    /** Channel name ("scriptor", "lab-hiring"). Empty for a DM, whose name is the other people's names. */
    name: text("name").notNull(),
    topic: text("topic"),
    /** Lowest permission level that may post. "admin" makes a channel such as #announcements read only for Members. */
    postLevel: text("post_level", { enum: ["member", "admin"] }).notNull().default("member"),
    /** DMs only: the sorted member ids joined with commas, so the same people always reach the same DM. */
    dmKey: text("dm_key"),
    lastMessageAt: integer("last_message_at"),
    /** The sidebar category an Admin put it in. Null: its automatic one (packages/shared chat-categories). */
    categoryId: text("category_id"),
    /** Order inside its category. */
    position: integer("position").notNull().default(0),
    createdBy: text("created_by"),
    createdAt: integer("created_at").notNull(),
    archivedAt: integer("archived_at"),
    archivedBy: text("archived_by"),
    /** Deleted by a Superadmin: gone for everyone. The row stays (renamed, so the name is free again) for the audit log. */
    deletedAt: integer("deleted_at"),
    deletedBy: text("deleted_by"),
  },
  (t) => [
    uniqueIndex("conversations_name_idx").on(t.name).where(sql`${t.kind} != 'dm'`),
    uniqueIndex("conversations_dm_key_idx").on(t.dmKey),
    index("conversations_project_idx").on(t.projectId),
    index("conversations_last_message_idx").on(t.lastMessageAt),
  ],
);

export const conversationMembers = sqliteTable(
  "conversation_members",
  {
    conversationId: text("conversation_id").notNull(),
    userId: text("user_id").notNull(),
    lastReadMessageId: text("last_read_message_id"),
    lastReadAt: integer("last_read_at"),
    /** How far the others see this person has read. Set by reading or posting, never by joining; "Mark as unread" leaves it. */
    seenAt: integer("seen_at"),
    /** Messages from others since lastReadAt (thread-only replies and system lines do not count). */
    unreadCount: integer("unread_count").notNull().default(0),
    /** An unread message mentions the person or @everyone. */
    mentioned: integer("mentioned", { mode: "boolean" }).notNull().default(false),
    muted: integer("muted", { mode: "boolean" }).notNull().default(false),
    /** What this person is told about: every message, only mentions, replies and DMs (the default), or nothing. `muted` is true exactly when this is "nothing". */
    notifyLevel: text("notify_level", { enum: ["all", "mentions", "nothing"] }).notNull().$defaultFn(() => "all" as const),
    clearClutter: integer("clear_clutter", { mode: "boolean" }).notNull().default(false),
    joinedAt: integer("joined_at").notNull(),
    leftAt: integer("left_at"),
  },
  (t) => [primaryKey({ columns: [t.conversationId, t.userId] }), index("conversation_members_user_idx").on(t.userId)],
);

/** Which conversation an uploaded chat file belongs to, so file access can follow conversation access. */
export const chatAttachments = sqliteTable(
  "chat_attachments",
  {
    fileId: text("file_id").primaryKey(),
    conversationId: text("conversation_id").notNull(),
    uploadedBy: text("uploaded_by").notNull(),
    createdAt: integer("created_at").notNull(),
  },
  (t) => [index("chat_attachments_conversation_idx").on(t.conversationId)],
);

export const savedMessages = sqliteTable(
  "saved_messages",
  {
    userId: text("user_id").notNull(),
    conversationId: text("conversation_id").notNull(),
    messageId: text("message_id").notNull(),
    savedAt: integer("saved_at").notNull(),
    deletedAt: integer("deleted_at"),
    /** The first 200 characters, kept so the Saved list loads from one table. Emptied when the message is deleted. */
    excerpt: text("excerpt").notNull().default(""),
    authorName: text("author_name").notNull().default(""),
  },
  (t) => [primaryKey({ columns: [t.userId, t.messageId] }), index("saved_messages_user_idx").on(t.userId, t.savedAt)],
);

/** A Superadmin's export of a conversation. Written with an audit_log row in the same batch. */
export const chatExports = sqliteTable("chat_exports", {
  id: id(),
  conversationId: text("conversation_id").notNull(),
  requestedBy: text("requested_by").notNull(),
  reason: text("reason").notNull(),
  fileId: text("file_id"),
  createdAt: integer("created_at").notNull(),
});

/**
 * Chat sidebar categories (Discord style). Custom ones are made by Admins. An automatic category (Information, a
 * project, Channels, Company, Lab; ids in packages/shared chat-categories) gets a row only once an Admin reorders
 * the categories, to keep its position. Text and voice channels point here with their category_id.
 */
export const chatCategories = sqliteTable("chat_categories", {
  id: id(),
  kind: text("kind", { enum: ["custom", "information", "project", "channels", "company", "lab", "voice"] }).notNull(),
  /** Custom categories: the name. Automatic ones take theirs from what they are. */
  name: text("name"),
  projectId: text("project_id"),
  position: integer("position").notNull().default(0),
  createdBy: text("created_by"),
  createdAt: integer("created_at").notNull(),
  updatedAt: integer("updated_at").notNull(),
  deletedAt: integer("deleted_at"),
});

/** How many urgent messages a person sent on a Dhaka day. The limit is 5 a day, so urgent keeps meaning something. */
export const urgentUses = sqliteTable(
  "urgent_uses",
  {
    userId: text("user_id").notNull(),
    day: text("day").notNull(),
    count: integer("count").notNull().default(0),
  },
  (t) => [primaryKey({ columns: [t.userId, t.day] })],
);

/** "Remind me": a note, or a message to come back to, at a time. Sent by the 5 minute job, so the time can be a few minutes late. */
export const chatReminders = sqliteTable(
  "chat_reminders",
  {
    id: id(),
    userId: text("user_id").notNull(),
    conversationId: text("conversation_id"),
    messageId: text("message_id"),
    note: text("note").notNull().default(""),
    /** The first 140 characters of the message, kept so the list and the notification need no Durable Object call. */
    excerpt: text("excerpt").notNull().default(""),
    remindAt: integer("remind_at").notNull(),
    sentAt: integer("sent_at"),
    canceledAt: integer("canceled_at"),
    createdAt: integer("created_at").notNull(),
  },
  (t) => [index("chat_reminders_due_idx").on(t.sentAt, t.remindAt), index("chat_reminders_user_idx").on(t.userId, t.remindAt)],
);

/** A message written now and posted later by the 5 minute job (text only). Only its author sees it until it is sent. */
export const scheduledMessages = sqliteTable(
  "scheduled_messages",
  {
    id: id(),
    userId: text("user_id").notNull(),
    conversationId: text("conversation_id").notNull(),
    text: text("text").notNull(),
    sendAt: integer("send_at").notNull(),
    sentAt: integer("sent_at"),
    canceledAt: integer("canceled_at"),
    /** Set when it could not be sent (no longer allowed to post, channel archived). `failure` says why. */
    failedAt: integer("failed_at"),
    failure: text("failure"),
    createdAt: integer("created_at").notNull(),
  },
  (t) => [index("scheduled_messages_due_idx").on(t.sentAt, t.sendAt), index("scheduled_messages_user_idx").on(t.userId, t.sendAt)],
);

/** A named set of people that can be mentioned as `@handle` ("leads", "lab-team"). Anyone may create and change groups. */
export const userGroups = sqliteTable(
  "user_groups",
  {
    id: id(),
    name: text("name").notNull(),
    /** Lowercase, after the "@". Unique among live groups. */
    handle: text("handle").notNull(),
    createdBy: text("created_by").notNull(),
    createdAt: integer("created_at").notNull(),
    deletedAt: integer("deleted_at"),
    deletedBy: text("deleted_by"),
  },
  (t) => [uniqueIndex("user_groups_handle_idx").on(t.handle).where(sql`${t.deletedAt} IS NULL`)],
);

export const userGroupMembers = sqliteTable(
  "user_group_members",
  {
    groupId: text("group_id").notNull(),
    userId: text("user_id").notNull(),
    addedAt: integer("added_at").notNull(),
    /** Set when the person is taken out; a person added again clears it. */
    removedAt: integer("removed_at"),
  },
  (t) => [primaryKey({ columns: [t.groupId, t.userId] }), index("user_group_members_user_idx").on(t.userId)],
);

/** What a web address looks like (title, description, site), fetched once by the API and kept 7 days. `found` is 0 for a page with no preview, kept 1 day so it is not asked again. */
export const linkPreviews = sqliteTable(
  "link_previews",
  {
    url: text("url").primaryKey(),
    title: text("title"),
    description: text("description"),
    siteName: text("site_name"),
    found: integer("found").notNull(),
    fetchedAt: integer("fetched_at").notNull(),
    expiresAt: integer("expires_at").notNull(),
  },
  (t) => [index("link_previews_expires_idx").on(t.expiresAt)],
);
