import { index, integer, primaryKey, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";
import { id } from "./columns";

// Tables for the meetings module (docs/08-database/README.md). Owned by apps/api/src/modules/meetings.

/**
 * The repeat rule and the template every occurrence is built from (title, place,
 * invitees, wall-clock time and length of the first meeting). Lists expand it into
 * occurrences; an occurrence is stored in `meetings` the first time it is changed
 * or gets notes. `ended_at` is set when the series stops (it no longer expands).
 */
export const meetingSeries = sqliteTable(
  "meeting_series",
  {
    id: id(),
    projectId: text("project_id"),
    entityId: text("entity_id"),
    organizerId: text("organizer_id").notNull(),
    frequency: text("frequency", { enum: ["daily", "weekly", "monthly"] }).notNull(),
    interval: integer("interval").notNull().default(1),
    untilOn: text("until_on"),
    count: integer("count"),
    firstStartsAt: integer("first_starts_at").notNull(),
    firstEndsAt: integer("first_ends_at").notNull(),
    title: text("title").notNull(),
    agenda: text("agenda").notNull().default(""),
    kind: text("kind", { enum: ["online", "in_person"] }).notNull(),
    place: text("place"),
    link: text("link"),
    postToChannel: integer("post_to_channel", { mode: "boolean" }).notNull().default(false),
    /** Everyone invited except the organizer: string[]. */
    inviteeIds: text("invitee_ids", { mode: "json" }).$type<string[]>().notNull(),
    endedAt: integer("ended_at"),
    endedBy: text("ended_by"),
    createdAt: integer("created_at").notNull(),
    updatedAt: integer("updated_at").notNull(),
  },
  (t) => [index("meeting_series_project_idx").on(t.projectId)],
);

/** A one-off meeting, or an occurrence stored the first time it is changed or gets notes. Cancelled meetings stay on record. */
export const meetings = sqliteTable(
  "meetings",
  {
    id: id(),
    projectId: text("project_id"),
    entityId: text("entity_id"),
    seriesId: text("series_id"),
    /** Dhaka day of the occurrence in its series. */
    occurrenceOn: text("occurrence_on"),
    title: text("title").notNull(),
    agenda: text("agenda").notNull().default(""),
    startsAt: integer("starts_at").notNull(),
    endsAt: integer("ends_at").notNull(),
    kind: text("kind", { enum: ["online", "in_person"] }).notNull(),
    place: text("place"),
    link: text("link"),
    audience: text("audience", { enum: ["everyone", "specific"] }).notNull().default("specific"),
    organizerId: text("organizer_id").notNull(),
    postToChannel: integer("post_to_channel", { mode: "boolean" }).notNull().default(false),
    notes: text("notes").notNull().default(""),
    notesUpdatedAt: integer("notes_updated_at"),
    notesUpdatedBy: text("notes_updated_by"),
    cancelledAt: integer("cancelled_at"),
    cancelledBy: text("cancelled_by"),
    cancelReason: text("cancel_reason"),
    createdAt: integer("created_at").notNull(),
    updatedAt: integer("updated_at").notNull(),
  },
  (t) => [
    uniqueIndex("meetings_series_occurrence_idx").on(t.seriesId, t.occurrenceOn),
    index("meetings_starts_idx").on(t.startsAt),
    index("meetings_project_idx").on(t.projectId),
  ],
);

export const meetingInvitees = sqliteTable(
  "meeting_invitees",
  {
    meetingId: text("meeting_id").notNull(),
    userId: text("user_id").notNull(),
    /** Null until the organizer records attendance, then true or false. */
    attended: integer("attended", { mode: "boolean" }),
    attendanceRecordedBy: text("attendance_recorded_by"),
    attendanceRecordedAt: integer("attendance_recorded_at"),
  },
  (t) => [primaryKey({ columns: [t.meetingId, t.userId] }), index("meeting_invitees_user_idx").on(t.userId)],
);

export const meetingActionItems = sqliteTable(
  "meeting_action_items",
  {
    id: id(),
    meetingId: text("meeting_id").notNull(),
    text: text("text").notNull(),
    assigneeId: text("assignee_id"),
    dueOn: text("due_on"),
    doneAt: integer("done_at"),
    doneBy: text("done_by"),
    /** The card this item was turned into, once converted. */
    cardId: text("card_id"),
    position: text("position").notNull(),
    createdBy: text("created_by").notNull(),
    createdAt: integer("created_at").notNull(),
    updatedAt: integer("updated_at").notNull(),
    deletedAt: integer("deleted_at"),
    deletedBy: text("deleted_by"),
  },
  (t) => [index("meeting_action_items_meeting_idx").on(t.meetingId)],
);

/** Prevents duplicate 15-minute reminders. */
export const meetingRemindersSent = sqliteTable("meeting_reminders_sent", {
  meetingId: text("meeting_id").primaryKey(),
  sentAt: integer("sent_at").notNull(),
});

/**
 * A meeting's own waiting-room poster: one self-contained HTML page, shown in a sandboxed frame. Keyed by the series
 * id for repeating meetings (every occurrence shares it) and by the meeting id otherwise.
 */
export const meetingPosters = sqliteTable("meeting_posters", {
  meetingKey: text("meeting_key").primaryKey(),
  html: text("html").notNull(),
  updatedBy: text("updated_by").notNull(),
  updatedAt: integer("updated_at").notNull(),
});
