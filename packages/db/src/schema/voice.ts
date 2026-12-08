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
