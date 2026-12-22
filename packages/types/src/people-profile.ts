import type { DocumentRecord, UploadedDocument } from "./documents";
import type { ExpenseAccount, ExpenseRequest } from "./finance";
import type { FundOpportunityStage } from "./fund-tracker";
import type { LeaveBalance, LeaveRequest } from "./leave";
import type { LogBookWeekSummary } from "./logbook";
import type { MeetingSummary } from "./meetings";
import type { Person, PersonRef, PersonStatus } from "./core";
import type { PersonAccount } from "./people";
import type { ProjectRole } from "./projects";

// Types for the person hub: the profile tabs and the Superadmin offboarding flow
// (docs/01-product/connected-plan.md, sections 1.1 and 1.3).

/** Tabs after Overview. Which ones a viewer gets is in `PersonProfile.tabs`. */
export type ProfileTab = "work" | "meetings" | "logbook" | "leave" | "money" | "documents" | "account" | "activity";

/** Overview tab: the person plus what the viewer may open. */
export interface PersonProfile {
  person: Person;
  isSelf: boolean;
  /** Dhaka day the current approved leave ends, or null. Everyone who can open the profile sees this. */
  onLeaveUntil: string | null;
  projectCount: number;
  /** Tabs this viewer may open, in display order. */
  tabs: ProfileTab[];
  /** Superadmins only: set while an offboarding deactivation is scheduled. */
  scheduledDeactivation: ScheduledDeactivation | null;
}

export interface ScheduledDeactivation {
  /** Dhaka day, "2026-12-04". The account is deactivated at 18:00 that day. */
  on: string;
  by: PersonRef | null;
}

/** GET /v1/people/openable: people whose profile the viewer may open (names elsewhere become links). */
export interface OpenableProfiles {
  ids: string[];
}

export interface ProfileProject {
  id: string;
  name: string;
  key: string;
  status: "active" | "archived";
  role: ProjectRole;
  openCards: number;
}

export interface ProfileCard {
  id: string;
  reference: string;
  title: string;
  dueOn: string | null;
  overdue: boolean;
  laneName: string;
}

export interface ProfileProjectCards {
  project: { id: string; name: string; key: string };
  /** Overdue first, then by due date, then undated. */
  cards: ProfileCard[];
}

export interface ProfileFundCall {
  id: string;
  title: string;
  funder: string;
  stage: FundOpportunityStage;
  closesOn: string | null;
  role: "owner" | "team";
}

export interface PersonWork {
  /** True when a project Lead is looking: only projects both people belong to are listed. */
  sharedOnly: boolean;
  projects: ProfileProject[];
  cardsByProject: ProfileProjectCards[];
  /** Null unless the viewer is a Superadmin (the Fund tracker is Superadmin only). */
  fundCalls: ProfileFundCall[] | null;
}

export interface PersonMeetings {
  /** Soonest first. */
  upcoming: MeetingSummary[];
  /** Last 30 days, newest first. */
  recent: MeetingSummary[];
}

export interface PersonLogBook {
  /** True for people who do not write the Log Book (the CEO, inactive accounts). */
  exempt: boolean;
  /** Last 10 weeks, newest first. */
  weeks: LogBookWeekSummary[];
}

export interface PersonLeave {
  /** This leave year. */
  balances: LeaveBalance[];
  /** Pending and approved leave that has not ended, soonest first. */
  upcoming: LeaveRequest[];
  /** Everything else, newest first. */
  past: LeaveRequest[];
}

/** Expense requests and the member account. Salary stays in Finance. */
export interface PersonMoney {
  requests: ExpenseRequest[];
  account: ExpenseAccount;
}

export interface PersonDocuments {
  documents: DocumentRecord[];
  uploads: UploadedDocument[];
}

/** PATCH /v1/users/:id/profile (Superadmin). Same rules as the person's own profile edit. */
export interface PersonProfileEdit {
  /** The sign-in email. 409 (field "email") when another account uses it. The old address gets a notice. */
  email?: string;
  name?: string;
  title?: string;
  phone?: string;
  /** A confirmed avatar upload made by the Superadmin; null removes the photo. */
  avatarFileId?: string | null;
}

// ----- Offboarding -----

export interface OffboardingProjectRef {
  id: string;
  name: string;
  key: string;
}

export interface OffboardingCard {
  id: string;
  reference: string;
  title: string;
  dueOn: string | null;
  project: OffboardingProjectRef;
}

export interface OffboardingLeadership {
  project: OffboardingProjectRef;
  role: "lead" | "overseer";
  /** True when the person is the only Lead (or the Overseer): a replacement is required. */
  replacementRequired: boolean;
}

export interface OffboardingMeeting {
  /** A meeting id, or a series id when `series` is true (the whole series is handed over or ended). */
  id: string;
  series: boolean;
  title: string;
  /** UTC ISO start of the next occurrence. */
  startsAt: string;
  project: OffboardingProjectRef | null;
  inviteeCount: number;
}

export interface OffboardingRequest {
  kind: "expense" | "leave";
  id: string;
  /** "EXP-0187 Field travel" or "2 days of casual leave, 2 Dec to 3 Dec". */
  label: string;
  /** Expense requests only. */
  amountPoisha?: number;
}

export interface OffboardingFundCall {
  id: string;
  title: string;
  funder: string;
  stage: FundOpportunityStage;
}

/** Everything a person holds, from GET /v1/users/:id/offboarding. */
export interface Offboarding {
  person: PersonAccount;
  cards: OffboardingCard[];
  leadership: OffboardingLeadership[];
  meetings: OffboardingMeeting[];
  requests: OffboardingRequest[];
  /** Read only: approved expense money not yet paid to them. Pay it in Finance. */
  moneyDue: { duePoisha: number; paidPoisha: number; totalPoisha: number };
  fundCalls: OffboardingFundCall[];
  /** Channels they are a member of. They leave on deactivation; messages stay as history. */
  channelCount: number;
  /** Active members of every project named in `cards` and `leadership`, for the replacement pickers. */
  projectMembers: Record<string, PersonRef[]>;
  scheduledDeactivation: ScheduledDeactivation | null;
  status: PersonStatus;
}

export type OffboardMeetingAction = { meetingId: string; action: "handover"; to: string } | { meetingId: string; action: "cancel" };

/**
 * POST /v1/users/:id/offboard. Every list is optional and every item is skipped by leaving it out:
 * a skipped card stays as it is. A card is unassigned only when `assignTo` is null.
 */
export interface OffboardInput {
  cards?: { cardId: string; assignTo: string | null }[];
  leads?: { projectId: string; role: "lead" | "overseer"; replaceWith: string | null }[];
  meetings?: OffboardMeetingAction[];
  requests?: { kind: "expense" | "leave"; id: string; action: "approve" | "reject" | "cancel" | "skip"; note?: string }[];
  fundCalls?: { id: string; ownerId: string | null }[];
  /** Dhaka day, today or later. Omitted or null deactivates now; a day schedules it for 18:00 that day. */
  deactivateOn?: string | null;
}

export interface OffboardResult {
  person: PersonAccount;
  /** One plain line for each thing handed over. */
  handedOver: string[];
  /** One plain line for each thing left as it was. */
  skipped: string[];
  deactivatedNow: boolean;
  scheduledFor: string | null;
}
