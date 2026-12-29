import { index, integer, primaryKey, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";
import { id } from "./columns";

// A project's Notes tab (docs/01-product/project-notes-plan.md). The body is raw Markdown, rendered in the browser.
// Nothing is hard-deleted; every edit also writes a project_note_history row in the same batch.

export const projectNotes = sqliteTable(
  "project_notes",
  {
    id: id(),
    projectId: text("project_id").notNull(),
    title: text("title").notNull(),
    body: text("body").notNull(),
    pinned: integer("pinned", { mode: "boolean" }).notNull().default(false),
    /** The author sets it: other members may edit the text (true) or only read it (false, the default). */
    editableByOthers: integer("editable_by_others", { mode: "boolean" }).notNull().default(false),
    /** Locked note: JSON array of the member ids who may see it, besides the author. Null: every project member (and Admins). */
    visibleTo: text("visible_to", { mode: "json" }).$type<string[] | null>(),
    /** Goes up by one on every edit; a stale editor is refused. */
    version: integer("version").notNull().default(1),
    createdBy: text("created_by").notNull(),
    createdAt: integer("created_at").notNull(),
    updatedBy: text("updated_by").notNull(),
    updatedAt: integer("updated_at").notNull(),
    deletedAt: integer("deleted_at"),
    deletedBy: text("deleted_by"),
  },
  (t) => [index("project_notes_project_idx").on(t.projectId, t.deletedAt, t.pinned, t.updatedAt)],
);

/** One saved version of a note: written on create and on every edit, in the same batch. */
export const projectNoteHistory = sqliteTable(
  "project_note_history",
  {
    id: id(),
    noteId: text("note_id").notNull(),
    version: integer("version").notNull(),
    title: text("title").notNull(),
    body: text("body").notNull(),
    editedBy: text("edited_by").notNull(),
    editedAt: integer("edited_at").notNull(),
    /** "created", "edited" or "restored". */
    kind: text("kind").notNull().default("edited"),
  },
  (t) => [uniqueIndex("project_note_history_note_version_idx").on(t.noteId, t.version)],
);

/**
 * The stored pictures in a note (decision 0024). Written with the save that first names a picture, and only for the
 * person who uploaded it: whoever may read the note may then see the picture. A row stays when the picture is taken
 * out of the text, so older versions still show it.
 */
export const projectNoteImages = sqliteTable(
  "project_note_images",
  {
    noteId: text("note_id").notNull(),
    fileId: text("file_id").notNull(),
    addedBy: text("added_by").notNull(),
    addedAt: integer("added_at").notNull(),
  },
  (t) => [primaryKey({ columns: [t.noteId, t.fileId] }), index("project_note_images_file_idx").on(t.fileId)],
);
