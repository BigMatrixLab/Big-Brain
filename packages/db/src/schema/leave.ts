import { index, integer, primaryKey, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";
import { id, softDelete, stamps } from "./columns";

// Tables for Leave (docs/08-database/README.md, docs/01-product/leave-plan.md). Owned by apps/api/src/modules/leave.
// Days are Dhaka day keys (*_on); amounts are integer half days. Balances are computed, never stored.

export const leaveTypes = sqliteTable(
  "leave_types",
  {
    id: id(),
    name: text("name").notNull(),
    code: text("code").notNull(),
    /** Yearly allowance in half days. Null means no limit (Unpaid). */
    yearlyHalfDays: integer("yearly_half_days"),
    counts: text("counts", { enum: ["working_days", "calendar_days"] }).notNull().default("working_days"),
    needsEligibility: integer("needs_eligibility", { mode: "boolean" }).notNull().default(false),
    requiresNoteOverDays: integer("requires_note_over_days"),
    position: integer("position").notNull().default(0),
    /** Retired types cannot be asked for; old requests keep them. Never deleted. */
    retiredAt: integer("retired_at"),
    ...stamps,
  },
  (t) => [uniqueIndex("leave_types_code_idx").on(t.code)],
);

export const leaveRequests = sqliteTable(
  "leave_requests",
  {
    id: id(),
    userId: text("user_id").notNull(),
    typeId: text("type_id").notNull(),
    startOn: text("start_on").notNull(),
    endOn: text("end_on").notNull(),
    part: text("part", { enum: ["full", "am", "pm"] }).notNull().default("full"),
    halfDays: integer("half_days").notNull(),
    reason: text("reason").notNull(),
    attachmentFileId: text("attachment_file_id"),
    coverUserId: text("cover_user_id"),
    status: text("status", { enum: ["pending", "approved", "declined", "withdrawn", "cancelled"] }).notNull(),
    decidedBy: text("decided_by"),
    decidedAt: integer("decided_at"),
    /** The decline reason, or the note on a cancellation. */
    decisionNote: text("decision_note"),
    /** Set when a Superadmin recorded the leave for the person. */
    recordedBy: text("recorded_by"),
    /** Approved by the Superadmin who asked for it (the only Superadmin). */
    selfApproved: integer("self_approved", { mode: "boolean" }).notNull().default(false),
    ...stamps,
    ...softDelete,
  },
  (t) => [index("leave_requests_user_idx").on(t.userId, t.startOn), index("leave_requests_status_idx").on(t.status, t.startOn)],
);

export const leaveRequestHistory = sqliteTable(
  "leave_request_history",
  {
    id: id(),
    requestId: text("request_id").notNull(),
    action: text("action", { enum: ["requested", "recorded", "approved", "declined", "withdrawn", "restored", "cancelled"] }).notNull(),
    oldValue: text("old_value", { mode: "json" }),
    newValue: text("new_value", { mode: "json" }),
    changedBy: text("changed_by").notNull(),
    changedAt: integer("changed_at").notNull(),
  },
  (t) => [index("leave_request_history_idx").on(t.requestId)],
);

/** A Superadmin's change to a person's yearly balance of one type. Append-only. */
export const leaveAdjustments = sqliteTable(
  "leave_adjustments",
  {
    id: id(),
    userId: text("user_id").notNull(),
    typeId: text("type_id").notNull(),
    year: integer("year").notNull(),
    halfDays: integer("half_days").notNull(),
    note: text("note").notNull(),
    createdBy: text("created_by").notNull(),
    createdAt: integer("created_at").notNull(),
  },
  (t) => [index("leave_adjustments_user_idx").on(t.userId, t.year)],
);

/** Who may see and ask for a type that needs eligibility (maternity). Changes are audited. */
export const leaveEligibility = sqliteTable(
  "leave_eligibility",
  {
    userId: text("user_id").notNull(),
    typeId: text("type_id").notNull(),
    grantedBy: text("granted_by").notNull(),
    grantedAt: integer("granted_at").notNull(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.typeId] })],
);

/** Company holidays. Sample data until a Superadmin edits the list. */
export const holidays = sqliteTable(
  "holidays",
  {
    id: id(),
    day: text("day").notNull(),
    name: text("name").notNull(),
    /** "solutions", "lab", or null for both. */
    entityScope: text("entity_scope"),
    ...stamps,
    ...softDelete,
  },
  (t) => [index("holidays_day_idx").on(t.day)],
);
