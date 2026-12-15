import { index, integer, primaryKey, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";
import { id } from "./columns";

// Tables for the logbook module (docs/08-database/README.md). Owned by apps/api/src/modules/logbook.

export interface LogBookLineRow {
  id: string;
  text: string;
  /** Dhaka day key the line was first written. */
  day?: string;
}

/** One entry per person and Log Book week (Sunday to Thursday, Dhaka). Late = submitted after Thursday 23:59:59 Dhaka. */
export const logbookEntries = sqliteTable(
  "logbook_entries",
  {
    id: id(),
    userId: text("user_id").notNull(),
    /** The week's Sunday, Dhaka day "YYYY-MM-DD". */
    weekStartOn: text("week_start_on").notNull(),
    bullets: text("bullets", { mode: "json" }).$type<LogBookLineRow[]>().notNull(),
    status: text("status", { enum: ["draft", "submitted"] }).notNull(),
    submittedAt: integer("submitted_at"),
    /** Saved versions after the first submission (saves merged into one version count once). */
    editCount: integer("edit_count").notNull().default(0),
    isLate: integer("is_late", { mode: "boolean" }).notNull().default(false),
    /** True when the Thursday job filled this entry from the person's cards (they can still edit it). */
    autoFilled: integer("auto_filled", { mode: "boolean" }).notNull().default(false),
    /** Last save of the lines (draft or edit). */
    savedAt: integer("saved_at").notNull(),
    createdAt: integer("created_at").notNull(),
    updatedAt: integer("updated_at").notNull(),
  },
  (t) => [uniqueIndex("logbook_entries_user_week_idx").on(t.userId, t.weekStartOn), index("logbook_entries_week_idx").on(t.weekStartOn)],
);

/** Every submitted version: the first submission and each edit after it. Visible to the writer and Admins. */
export const logbookEntryHistory = sqliteTable(
  "logbook_entry_history",
  {
    id: id(),
    entryId: text("entry_id").notNull(),
    kind: text("kind", { enum: ["submitted", "edited"] }).notNull(),
    /** The lines as saved in this version. */
    bullets: text("bullets", { mode: "json" }).$type<string[]>().notNull(),
    editedBy: text("edited_by").notNull(),
    editedAt: integer("edited_at").notNull(),
  },
  (t) => [index("logbook_history_entry_idx").on(t.entryId, t.editedAt)],
);

/** One Friday email per missing week. */
export const logbookReminders = sqliteTable(
  "logbook_reminders",
  {
    userId: text("user_id").notNull(),
    weekStartOn: text("week_start_on").notNull(),
    emailedAt: integer("emailed_at").notNull(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.weekStartOn] })],
);
