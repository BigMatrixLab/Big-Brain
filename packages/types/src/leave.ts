import type { EntityId, PersonRef } from "./core";
import type { DayKey } from "./finance";

// Types for Leave (docs/01-product/leave-plan.md, docs/07-api "Leave"). Days are Dhaka day keys;
// amounts are integer half days ("halfDays"), never floats. Show them with leaveDaysLabel() from @big-brain/shared.

export type LeavePart = "full" | "am" | "pm";
export type LeaveCountMode = "working_days" | "calendar_days";
export type LeaveStatus = "pending" | "approved" | "declined" | "withdrawn" | "cancelled";

export interface LeaveType {
  id: string;
  name: string;
  /** Short stable code, such as "casual". */
  code: string;
  /** Yearly allowance in half days. Null means no limit (Unpaid). */
  yearlyHalfDays: number | null;
  /** Maternity counts calendar days; the rest count working days. */
  counts: LeaveCountMode;
  /** Shown only to people a Superadmin marked eligible. */
  needsEligibility: boolean;
  /** A medical note is expected (not enforced) for more days than this. Null for none. */
  requiresNoteOverDays: number | null;
  position: number;
  /** A retired type cannot be asked for any more; old requests keep it. */
  retired: boolean;
}

/** One person's balance of one type for one leave year (1 January to 31 December, Dhaka). */
export interface LeaveBalance {
  type: LeaveType;
  year: number;
  /** The type's yearly allowance. Null when there is no limit. */
  yearlyHalfDays: number | null;
  /** Superadmin adjustments for the year (+ or -). */
  adjustmentHalfDays: number;
  /** Approved days in the year. */
  usedHalfDays: number;
  /** Pending days in the year, shown apart. */
  pendingHalfDays: number;
  /** yearly + adjustments - used. Null when there is no limit. Can be negative only after an adjustment. */
  leftHalfDays: number | null;
}

export interface LeaveAttachment {
  fileId: string;
  name: string;
  contentType: string;
  sizeBytes: number;
}

export interface LeaveRequest {
  id: string;
  person: PersonRef;
  type: Pick<LeaveType, "id" | "name" | "code">;
  startOn: DayKey;
  endOn: DayKey;
  part: LeavePart;
  /** Half days this request uses (weekends and holidays not counted). */
  halfDays: number;
  reason: string;
  attachment: LeaveAttachment | null;
  cover: PersonRef | null;
  status: LeaveStatus;
  decidedBy: PersonRef | null;
  /** UTC ISO timestamp. */
  decidedAt: string | null;
  /** The decline reason, or the note on a cancellation. */
  decisionNote: string | null;
  /** Set when a Superadmin recorded the leave for the person. */
  recordedBy: PersonRef | null;
  /** Approved by the Superadmin who asked for it (only when they are the only Superadmin). */
  selfApproved: boolean;
  /** UTC ISO timestamp. */
  createdAt: string;
  /** What the signed-in person may do now. */
  canWithdraw: boolean;
  canCancel: boolean;
}

export interface LeaveHistoryEntry {
  id: string;
  action: "requested" | "recorded" | "approved" | "declined" | "withdrawn" | "restored" | "cancelled";
  summary: string;
  actor: PersonRef;
  /** UTC ISO timestamp. */
  at: string;
}

/** A request with what a Superadmin needs to decide it. */
export interface LeaveRequestDetail {
  request: LeaveRequest;
  /** The person's balances for the year the request starts in. */
  balances: LeaveBalance[];
  /** Other people's approved or pending leave that overlaps this request. */
  overlapping: LeaveCalendarEntry[];
  /** Newest first. */
  history: LeaveHistoryEntry[];
}

export interface LeaveMe {
  year: number;
  /** One per type the person can ask for (maternity only when eligible; retired types left out). */
  balances: LeaveBalance[];
  /** The person's own requests, newest first. */
  requests: LeaveRequest[];
}

export interface Holiday {
  id: string;
  day: DayKey;
  name: string;
  /** Null means both Company and Lab. */
  entityId: EntityId | null;
}

/** One block of leave on the team calendar. */
export interface LeaveCalendarEntry {
  id: string;
  person: PersonRef;
  entityIds: EntityId[];
  startOn: DayKey;
  endOn: DayKey;
  part: LeavePart;
  halfDays: number;
  /** Pending shows to Superadmins only. */
  status: "approved" | "pending";
  /** True for everyone but Superadmins (and the person): type and reason are left out. */
  redacted: boolean;
  type?: Pick<LeaveType, "id" | "name" | "code">;
  reason?: string;
}

export interface LeaveCalendar {
  from: DayKey;
  to: DayKey;
  entries: LeaveCalendarEntry[];
  holidays: Holiday[];
}

export interface LeaveCalendarQuery {
  from: DayKey;
  to: DayKey;
  entity?: EntityId | "all";
}

export interface LeavePreviewQuery {
  typeId: string;
  start: DayKey;
  end: DayKey;
  part?: LeavePart;
}

/** What the request form shows before sending: the days it will use and the balance after. */
export interface LeavePreview {
  halfDays: number;
  /** Balance left now. Null for a type with no limit. */
  leftHalfDays: number | null;
  /** Balance left if approved. Null for a type with no limit. */
  afterHalfDays: number | null;
  overBalance: boolean;
  /** An existing pending or approved request on one of these days. */
  overlap: { id: string; startOn: DayKey; endOn: DayKey; status: "pending" | "approved" } | null;
  /** The reason it cannot be sent, in words, or null. */
  problem: string | null;
}

export interface LeaveRequestInput {
  typeId: string;
  start: DayKey;
  end: DayKey;
  part?: LeavePart;
  reason: string;
  /** From uploading the file (owner module "leave"). */
  attachmentFileId?: string | null;
  coverUserId?: string | null;
}

export interface LeaveRecordInput extends LeaveRequestInput {
  userId: string;
}

export interface LeaveRequestsQuery {
  /** One status, or "decided" for approved, declined, withdrawn and cancelled. Default: every status, pending first. */
  status?: LeaveStatus | "decided";
}

export interface LeaveDecisionInput {
  /** Required to decline. */
  note?: string | null;
}

export interface LeaveTypeInput {
  name: string;
  code: string;
  yearlyHalfDays: number | null;
  counts: LeaveCountMode;
  needsEligibility: boolean;
  requiresNoteOverDays: number | null;
}

export interface LeaveTypeUpdate extends Partial<Omit<LeaveTypeInput, "code">> {
  /** Retire or bring back a type. Types are never deleted. */
  retired?: boolean;
  position?: number;
}

export interface HolidayInput {
  day: DayKey;
  name: string;
  entityId?: EntityId | null;
}

export interface LeaveAdjustment {
  id: string;
  type: Pick<LeaveType, "id" | "name" | "code">;
  year: number;
  halfDays: number;
  note: string;
  by: PersonRef;
  /** UTC ISO timestamp. */
  at: string;
}

export interface LeaveAdjustmentInput {
  userId: string;
  typeId: string;
  year: number;
  /** Positive adds days, negative takes them away. Not zero. */
  halfDays: number;
  /** Why, 3 to 300 characters. */
  note: string;
}

/** One person's leave setup, for the Superadmin Settings tab. */
export interface LeavePersonSettings {
  person: PersonRef;
  year: number;
  /** Every type, so a Superadmin sees the maternity balance only once eligible. */
  balances: LeaveBalance[];
  /** Type ids the person is eligible for (types that need it). */
  eligibleTypeIds: string[];
  adjustments: LeaveAdjustment[];
}

export interface LeaveEligibilityInput {
  userId: string;
  typeId: string;
  eligible: boolean;
}
