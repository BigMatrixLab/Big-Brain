import { index, integer, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";
import { id, softDelete, stamps } from "./columns";

// Voice rooms (docs/08-database, "Voice"; decision 0016). Owned by apps/api/src/modules/voice.
// Only room settings live here. Who is in a room, muted or sharing lives in the VoiceRoom
// Durable Object while the room is live; there is no join or leave history and no recording.

/**
 * Settings for a room. A DM room's id is its conversation id, and a row exists only
 * once someone changes a default. A voice channel (stored kind "lounge", id "lng_...")
 * always has a row, made by an Admin: either for one project (project_id) or open to
 * an entity's people (entity_scope, null for everyone). "channel" rows are from the
 * time text channels had rooms; those rooms can no longer be joined.
 */
export const voiceRooms = sqliteTable(
  "voice_rooms",
  {
    id: id(),
    kind: text("kind", { enum: ["channel", "dm", "lounge"] }).notNull(),
    /** Null for a lounge. */
    conversationId: text("conversation_id"),
    /** Voice channels only: "Scriptor", "Lab lounge". */
    name: text("name"),
    /** Voice channels only: the project whose members (plus Admins) use it. */
    projectId: text("project_id"),
    /** Voice channels without a project: "solutions" or "lab"; null means everyone. */
    entityScope: text("entity_scope", { enum: ["solutions", "lab"] }),
    /** Order in the voice channels list, within its project or the company group. */
    position: integer("position").notNull().default(0),
    /** Voice channels: the Chat sidebar category an Admin put it in. Null: its automatic one. */
    categoryId: text("category_id"),
    enabled: integer("enabled", { mode: "boolean" }).notNull().default(true),
    mode: text("mode", { enum: ["voice", "music"] }).notNull().default("voice"),
    /**
     * Voice channels only: just the people on its allow list (voice_room_people, rule "allow") use it, plus Admins
     * and Superadmins. The project and entity above are kept, but do not open it to anyone while this is on.
     */
    inviteOnly: integer("invite_only", { mode: "boolean" }).notNull().default(false),
    ...stamps,
    ...softDelete,
  },
  (t) => [
    uniqueIndex("voice_rooms_conversation_idx").on(t.conversationId),
    index("voice_rooms_kind_idx").on(t.kind),
    index("voice_rooms_project_idx").on(t.projectId),
  ],
);

/**
 * A voice channel's people rules, set by Admins and Superadmins: "allow" puts someone on an invite-only room's
 * list; "block" keeps someone out of the room whatever its audience (Superadmins cannot be blocked). One rule per
 * person per room. Removing a rule deletes its row; the change is in the audit log.
 */
export const voiceRoomPeople = sqliteTable(
  "voice_room_people",
  {
    roomId: text("room_id").notNull(),
    userId: text("user_id").notNull(),
    rule: text("rule", { enum: ["allow", "block"] }).notNull(),
    createdAt: integer("created_at").notNull(),
    createdBy: text("created_by"),
  },
  (t) => [uniqueIndex("voice_room_people_room_user_idx").on(t.roomId, t.userId), index("voice_room_people_user_idx").on(t.userId)],
);

/**
 * Guest meetings (decision 0021): a room staff open for people outside Big Brain, joined with a link
 * (and optionally a password). Only the settings live here. Guests are never stored: they exist inside the
 * room's Durable Object while they are in the meeting. The password is kept encrypted so the host can read it
 * again; the link code is random and long.
 */
export const guestMeetings = sqliteTable(
  "guest_meetings",
  {
    id: id(),
    code: text("code").notNull(),
    title: text("title").notNull(),
    hostId: text("host_id").notNull(),
    /** Optional window, Unix ms in UTC. After ends_at the link says the meeting has ended. */
    startsAt: integer("starts_at"),
    endsAt: integer("ends_at"),
    /** AES-GCM text from encryptString; null means no password. */
    passwordEnc: text("password_enc"),
    /** "anyone": link (and password) is enough. "approval": a waiting room, the host admits each guest. */
    accessMode: text("access_mode", { enum: ["anyone", "approval"] }).notNull().default("anyone"),
    maxPeople: integer("max_people").notNull().default(10),
    guestChat: integer("guest_chat", { mode: "boolean" }).notNull().default(true),
    joinMuted: integer("join_muted", { mode: "boolean" }).notNull().default(false),
    /** Set when the host (or a Superadmin) ends it. */
    endedAt: integer("ended_at"),
    ...stamps,
    ...softDelete,
  },
  (t) => [uniqueIndex("guest_meetings_code_idx").on(t.code), index("guest_meetings_host_idx").on(t.hostId)],
);

/**
 * Guest meeting usage per Dhaka month, as totals only (decision 0021): no join or leave history. Added to when a
 * guest meeting's room empties. person_minutes is the room's busiest moment times its length, an upper estimate.
 */
export const guestUsage = sqliteTable("guest_usage", {
  month: text("month").primaryKey(),
  meetings: integer("meetings").notNull().default(0),
  minutes: integer("minutes").notNull().default(0),
  personMinutes: integer("person_minutes").notNull().default(0),
});
