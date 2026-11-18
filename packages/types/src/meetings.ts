import type { EntityId, PersonRef } from "./core";

// Types for the meetings module. Times are UTC ISO strings; the UI shows them in Dhaka time.

/** Online meetings have a link; in-person meetings have a place. */
export type MeetingKind = "online" | "in-person";

/** An invitee's answer. `null` means no reply yet. */
export type MeetingResponse = "yes" | "no" | "maybe";

export type MeetingStatus = "scheduled" | "cancelled";

/**
 * `upcoming`: not ended yet, soonest first. `past`: ended, latest first.
 * `week`: this Dhaka week (Sunday to Saturday), in time order.
 */
export type MeetingRange = "upcoming" | "past" | "week";

export interface MeetingListQuery {
  range?: MeetingRange;
  /** A project's meetings: every project member (and Admins) sees all of them, invited or not. */
  projectId?: string;
  /** ISO instants. With either set, `range` is ignored and meetings overlapping [from, to) are returned. */
  from?: string;
  to?: string;
  /** Admins and Superadmins: the toolbar's entity filter. Meetings for both entities always match. */
  entity?: "all" | EntityId;
}

export interface MeetingInvitee {
  person: PersonRef;
  response: MeetingResponse | null;
  respondedAt: string | null;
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
  /** Invited people, including the organiser. */
  canRespond: boolean;
  canEditNotes: boolean;
  /** Add, assign and check off action items: invited people. */
  canManageActionItems: boolean;
  /** Organiser (and editors), once the meeting has started. */
  canRecordAttendance: boolean;
}

/** A meeting as it appears in lists. */
export interface MeetingSummary {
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
  /** Solutions, Lab, or null for both (a company town hall). */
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
  /** The signed-in person's answer. Null when they have not answered or are not invited. */
  myResponse: MeetingResponse | null;
  hasNotes: boolean;
  openActionItems: number;
}

export interface MeetingNotes {
  text: string;
  updatedAt: string | null;
  updatedBy: PersonRef | null;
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
