import { index, integer, sqliteTable, text } from "drizzle-orm/sqlite-core";
import { id } from "./columns";

// The Clips library (docs/01-product/clips-plan.md): short MP4s with sound for chat and meetings.
// Deleting a clip is soft (deleted_at, deleted_by) but its two R2 files are removed at once, so the 1 GB limit frees up.

export const clips = sqliteTable(
  "clips",
  {
    id: id(),
    title: text("title").notNull(),
    /** Null for a system clip. */
    ownerId: text("owner_id"),
    system: integer("system", { mode: "boolean" }).notNull().default(false),
    /** "public" (default) or "private". */
    visibility: text("visibility").notNull().default("public"),
    videoFileId: text("video_file_id").notNull(),
    posterFileId: text("poster_file_id"),
    sizeBytes: integer("size_bytes").notNull(),
    durationMs: integer("duration_ms").notNull(),
    width: integer("width"),
    height: integer("height"),
    createdAt: integer("created_at").notNull(),
    updatedAt: integer("updated_at").notNull(),
    deletedAt: integer("deleted_at"),
    deletedBy: text("deleted_by"),
  },
  (t) => [index("clips_owner_idx").on(t.ownerId, t.deletedAt), index("clips_list_idx").on(t.deletedAt, t.visibility, t.createdAt)],
);
