import { index, integer, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";
import { id, softDelete, stamps } from "./columns";

// Voice rooms (docs/08-database, "Voice"; decision 0016). Owned by apps/api/src/modules/voice.
// Only room settings live here. Who is in a room, muted or sharing lives in the VoiceRoom
// Durable Object while the room is live; there is no join or leave history and no recording.

/**
 * Settings for a room. A channel or DM room's id is its conversation id, and a row
 * exists only once someone changes a default (project and DM rooms are on, company
 * and private channel rooms are off until an Admin switches them on). A lounge always
 * has a row ("lng_..."), made by an Admin.
 */
export const voiceRooms = sqliteTable(
  "voice_rooms",
  {
    id: id(),
    kind: text("kind", { enum: ["channel", "dm", "lounge"] }).notNull(),
    /** Null for a lounge. */
    conversationId: text("conversation_id"),
    /** Lounges only: "Lab lounge". Channel rooms take the channel's name. */
    name: text("name"),
    enabled: integer("enabled", { mode: "boolean" }).notNull().default(true),
    mode: text("mode", { enum: ["voice", "music"] }).notNull().default("voice"),
    ...stamps,
    ...softDelete,
  },
  (t) => [uniqueIndex("voice_rooms_conversation_idx").on(t.conversationId), index("voice_rooms_kind_idx").on(t.kind)],
);
