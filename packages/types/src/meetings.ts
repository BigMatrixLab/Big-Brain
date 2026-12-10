import type { EntityId, PersonRef } from "./core";

// Types for the meetings module. Times are UTC ISO strings; the UI shows them in Dhaka time.
// Meetings have no RSVP (feature plan, Meetings): invitees are told, and the organiser records attendance.

/** Online meetings have a link; in-person meetings have a place. */
export type MeetingKind = "online" | "in-person";

export type MeetingStatus = "scheduled" | "cancelled";

/**
 * How a meeting repeats (feature plan: daily, weekly, monthly or custom).
 * Custom is daily or weekly with `interval` above 1 ("every 2 weeks").
 * Occurrences keep the first meeting's Dhaka wall-clock time. Monthly
 * meetings on the 29th to 31st fall on the last day of shorter months.
 */
export interface MeetingRecurrence {
  frequency: "daily" | "weekly" | "monthly";
  /** Every N days, weeks or months. 1 or more. */
  interval: number;
  /** Last Dhaka day an occurrence may fall on ("YYYY-MM-DD"), inclusive. */
  until: string | null;
  /** Or the number of occurrences, including the first. */
  count: number | null;
}

/** Which meetings of a series a change or cancellation applies to. */
export type MeetingScope = "this" | "following";

/** The series an occurrence belongs to. */
export interface MeetingSeriesRef {
  id: string;
  recurrence: MeetingRecurrence;
  /** Start of the series' first occurrence (anchors the weekday and day of month). */
  start: string;
}

/**
 * `upcoming`: not ended yet, soonest first. `past`: ended, latest first.
 * `week`: this Dhaka week (Sunday to Saturday), in time order.
 * Repeating meetings are expanded into occurrences for up to 8 weeks either side of now.
 */
export type MeetingRange = "upcoming" | "past" | "week";

export interface MeetingListQuery {
  range?: MeetingRange;
  /** A project's meetings: every project member (and Admins) sees all of them, invited or not. */
  projectId?: string;
  /** ISO instants. With either set, `range` is ignored and meetings overlapping [from, to) are returned. */
  from?: string;
  to?: string;
  /** Admins and Superadmins: "all" lists every meeting in the window, not only the ones they organise or are invited to (the Dashboard's Meetings number). Ignored for everyone else. */
  show?: "mine" | "all";
  /** Admins and Superadmins: the toolbar's entity filter. Meetings for both entities always match. */
  entity?: "all" | EntityId;
}

export interface MeetingInvitee {
  person: PersonRef;
  /** Recorded by the organiser after the meeting. `null` until then. */
  attended: boolean | null;
}

export interface MeetingProjectRef {
  id: string;
  name: string;
  entityId: EntityId;
}

/** What the signed-in person may do with a meeting. The API enforces the same rules. */
export interface MeetingPermissions {
  /** Organiser, the project's Lead, Admins and Superadmins. */
  canEdit: boolean;
  canCancel: boolean;
  /** The same people as `canEdit`; invitees and project members read the notes. */
  canEditNotes: boolean;
  /** Add, assign, check off and remove action items. Assignees may also check off their own. */
  canManageActionItems: boolean;
  /** Organiser (and editors), once the meeting has started. */
  canRecordAttendance: boolean;
  /** Make cards from action items: project members, Admins and Superadmins, when the meeting has a project that is not archived. */
  canMakeCards: boolean;
}

/** A meeting (or one occurrence of a repeating meeting) as it appears in lists. */
export interface MeetingSummary {
  /** Occurrences of a series have ids like "<series id>__2026-11-25". */
  id: string;
  title: string;
  start: string;
  end: string;
  kind: MeetingKind;
  /** Room or address, for in-person meetings. */
  place: string | null;
  /** Video call link, for online meetings. */
  link: string | null;
  project: MeetingProjectRef | null;
  /** Company, Lab, or null for both (a company town hall). */
  entityId: EntityId | null;
  organizer: PersonRef;
  /** Everyone invited except the organiser. */
  invitees: MeetingInvitee[];
  status: MeetingStatus;
  cancelledAt: string | null;
  cancelReason: string | null;
  /** True when the signed-in person is invited (or organises it). */
  isInvited: boolean;
  isOrganizer: boolean;
  /** Set when this meeting is one occurrence of a repeating series. */
  series: MeetingSeriesRef | null;
  hasNotes: boolean;
  openActionItems: number;
}

export interface MeetingNotes {
  text: string;
  updatedAt: string | null;
  updatedBy: PersonRef | null;
}

/** The card an action item became. */
export interface MeetingActionItemCard {
  id: string;
  reference: string;
  projectId: string;
}

export interface MeetingActionItem {
  id: string;
  text: string;
  assignee: PersonRef | null;
  /** Calendar day in Dhaka, "YYYY-MM-DD". */
  dueDate: string | null;
  done: boolean;
  doneAt: string | null;
  createdBy: PersonRef;
  createdAt: string;
  /** The card this item was turned into, or null. Hidden (null) from people who cannot open the project. */
  card: MeetingActionItemCard | null;
}

/** A meeting with everything the detail page shows. */
export interface Meeting extends MeetingSummary {
  agenda: string;
  notes: MeetingNotes;
  actionItems: MeetingActionItem[];
  /** The organiser also posted it in the project channel. */
  postedToChannel: boolean;
  createdAt: string;
  updatedAt: string;
  permissions: MeetingPermissions;
}

export interface MeetingInput {
  title: string;
  start: string;
  end: string;
  kind: MeetingKind;
  place?: string;
  link?: string;
  /** Leave out for a meeting outside any project (Admins and Superadmins only). */
  projectId?: string;
  inviteeIds: string[];
  agenda?: string;
  /** For meetings outside a project. Defaults to the project's entity, or both. */
  entityId?: EntityId | null;
  /** Also post the meeting in the project channel. */
  postToChannel?: boolean;
  /**
   * Repeat the meeting. On an update with scope "following", a new rule applies
   * from this occurrence on and `null` stops the series here.
   */
  recurrence?: MeetingRecurrence | null;
}

export interface MeetingActionItemInput {
  text: string;
  assigneeId?: string | null;
  dueDate?: string | null;
}

export interface MeetingActionItemPatch {
  text?: string;
  assigneeId?: string | null;
  dueDate?: string | null;
  done?: boolean;
}

/** A project the signed-in person can see, and whether they may call meetings for it. */
export interface MeetingProjectOption extends MeetingProjectRef {
  memberIds: string[];
  canCreate: boolean;
}

/** What the "New meeting" form needs. */
export interface MeetingPlanningOptions {
  /** True when the person may create at least one meeting. */
  canCreate: boolean;
  /** Admins and Superadmins may call a meeting outside any project. */
  canCreateWithoutProject: boolean;
  projects: MeetingProjectOption[];
  /** Active people who can be invited. */
  people: PersonRef[];
}

export interface MeetingBusyQuery {
  personIds: string[];
  start: string;
  end: string;
  /** Skip this meeting (when editing it). */
  excludeMeetingId?: string;
}

/** An invitee who already has a meeting at that time. */
export interface MeetingConflict {
  person: PersonRef;
  start: string;
  end: string;
  /** The other meeting's title, only when the signed-in person may see it. */
  title: string | null;
}

/** A meeting's own waiting-room poster, as one HTML page. `html` is null when none was uploaded. */
export interface MeetingPoster {
  html: string | null;
  updatedAt: string | null;
}
