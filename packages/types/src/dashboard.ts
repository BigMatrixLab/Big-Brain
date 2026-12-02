import type { EntityId, Level, PersonRef } from "./core";
import type { LogBookWeek } from "./logbook";

/*
 * Types for Home (GET /api/v1/me/home) and the entity dashboard
 * (GET /api/v1/dashboard?entity=). Names start with Home or Dashboard so they
 * never clash with the fuller records other modules define.
 */

/** "all" or one entity, as the toolbar's entity filter sends it. */
export type DashboardEntityFilter = "all" | EntityId;

/** A card as Home and the dashboard show it: enough to decide what to open. */
export interface DashboardCard {
  id: string;
  /** Human-facing reference, "SCR-42". Board links use it. */
  ref: string;
  title: string;
  project: { id: string; name: string; entityId: EntityId };
  /** The lane it sits in: "In progress". */
  laneName: string;
  /** UTC ISO due date, or null. */
  dueAt: string | null;
  assignees: PersonRef[];
  checklist?: { done: number; total: number };
  commentCount?: number;
}

export interface DashboardMeeting {
  id: string;
  title: string;
  /** UTC ISO start and end. */
  start: string;
  end: string;
  kind: "online" | "in-person";
  /** Room or call name: "Meeting room 2", "Google Meet". */
  place?: string;
  project?: { id: string; name: string };
  /** Entities the meeting belongs to: both for a company-wide meeting. Shown to Admins and Superadmins. */
  entityIds: EntityId[];
  organizer: PersonRef;
  inviteeCount: number;
}

/** This week's Log Book for the signed-in person. */
export type HomeLogBookState = "not_started" | "draft" | "submitted";

export interface HomeLogBook {
  week: LogBookWeek;
  state: HomeLogBookState;
  /** Dhaka day keys ("2026-11-16") with at least one line. */
  loggedDays: string[];
  lineCount: number;
  /** UTC ISO, when state is "submitted". */
  submittedAt: string | null;
  /** Earlier weeks still not logged, oldest first. */
  missingWeeks: LogBookWeek[];
}

/** An expense request waiting for a Superadmin. */
export interface DashboardExpenseRequest {
  id: string;
  /** "EXP-0204". */
  reference: string;
  purpose: string;
  amountPoisha: number;
  requester: PersonRef;
  /** UTC ISO. */
  submittedAt: string;
  project?: { id: string; name: string };
  entityId: EntityId;
}

/** One waiting decision in the Home inbox. Expense and leave rows can be approved or declined from Home. */
export type ApprovalItem =
  | ({ kind: "expense" } & DashboardExpenseRequest)
  | {
      kind: "leave";
      id: string;
      requester: PersonRef;
      /** The leave type's name, "Casual leave". */
      typeName: string;
      /** Dhaka day keys. */
      from: string;
      to: string;
      /** Days asked for; a half day counts 0.5. */
      days: number;
      /** UTC ISO. */
      submittedAt: string;
    }
  | {
      kind: "fund_deadline";
      id: string;
      title: string;
      funder: string;
      /** Dhaka day key, today or up to 7 days ahead. */
      closesOn: string;
    };

export interface HomeApprovals {
  /** Everything waiting across all kinds (expense requests, leave requests, closing funding calls), not only the ones listed. */
  count: number;
  /** Expense requests waiting, all of them. */
  expenseCount: number;
  /** Total of the waiting expense requests. */
  totalPoisha: number;
  /** Oldest first, at most three expense requests. */
  waiting: DashboardExpenseRequest[];
  /**
   * The one inbox, at most 10: expense and leave requests oldest first, then funding calls closing
   * within 7 days, soonest first. Leave is for Superadmins; funding calls are for Superadmins and the call's owner.
   */
  items: ApprovalItem[];
}

/** GET /api/v1/me/home: everything Home shows, for the signed-in person. */
export interface HomeSummary {
  /** Cards assigned to me, not done, overdue or due within 7 days, soonest first. */
  myCards: DashboardCard[];
  /** Null for people exempt from the Log Book (the CEO). */
  logBook: HomeLogBook | null;
  /** My meetings today (Dhaka), earliest first, including ones that have ended. */
  meetingsToday: DashboardMeeting[];
  /** My meetings after today, within the next 7 days. */
  meetingsUpcoming: DashboardMeeting[];
  unreadNotifications: number;
  /** Superadmins, and anyone who owns a funding call closing within 7 days; null for everyone else. */
  approvals: HomeApprovals | null;
}

/** A project's health in one word, from its overdue cards. */
export type DashboardProjectStatus = "on_track" | "at_risk" | "behind";

export interface DashboardProject {
  id: string;
  name: string;
  entityId: EntityId;
  status: DashboardProjectStatus;
  lead: PersonRef;
  overseer: PersonRef | null;
  memberCount: number;
  openCards: number;
  overdueCards: number;
}

/** One person's Log Book state for one week, the same states as the Log Book grid. */
export type DashboardLogBookState = "submitted" | "late" | "missing" | "open" | "exempt" | "future";

export interface DashboardLogBookRow {
  person: PersonRef;
  entityIds: EntityId[];
  /** State per week id ("2026-11-15"). */
  weeks: Record<string, DashboardLogBookState>;
}

export interface DashboardLogBook {
  /** The last six weeks including this one, oldest first. */
  weeks: LogBookWeek[];
  /** Everyone who must log, in name order. The CEO is never listed. */
  people: DashboardLogBookRow[];
}

export interface DashboardLogBookCounts {
  weekId: string;
  submitted: number;
  late: number;
  missing: number;
  /** Not submitted yet, before the deadline. */
  open: number;
  /** People who must log this week. */
  expected: number;
}

export interface DashboardStats {
  activeProjects: number;
  overdueCards: number;
  /** The current Log Book week. */
  logBook: DashboardLogBookCounts;
  /** The week before, which is past its deadline. */
  logBookLastWeek: DashboardLogBookCounts;
  /** Meetings in the next 7 days. */
  meetingsThisWeek: number;
  /** Active people in the entity. */
  teamCount: number;
}

export interface DashboardTeamMember {
  person: PersonRef;
  level: Level;
  title?: string;
  entityIds: EntityId[];
  status: "active" | "invited";
}

export interface DashboardBudgetHead {
  id: string;
  name: string;
  allocatedPoisha: number;
  spentPoisha: number;
}

export interface DashboardFund {
  id: string;
  name: string;
  entityId: EntityId;
  /** "Grant", "Investment", "Client payment", "Internal". */
  kind: string;
  totalPoisha: number;
  spentPoisha: number;
  heads: DashboardBudgetHead[];
  /** Last closed month, "2026-10". */
  closedThrough: string | null;
}

/** Document types at launch, as the Document Hub names them. */
export type DashboardDocumentKind =
  | "payslip"
  | "offer-letter"
  | "appointment-letter"
  | "payment-voucher"
  | "invoice"
  | "quotation"
  | "experience-certificate"
  | "salary-certificate"
  | "employment-certificate"
  | "release-letter"
  | "noc"
  | "notice";

export interface DashboardDocument {
  id: string;
  title: string;
  kind: DashboardDocumentKind;
  referenceNumber: string;
  entityId: EntityId;
  /** UTC ISO. */
  issuedAt: string;
  issuedTo: PersonRef;
}

/** GET /api/v1/dashboard?entity=: Admins and Superadmins. Finance parts are null for Admins. */
export interface EntityDashboard {
  entity: DashboardEntityFilter;
  stats: DashboardStats;
  /** Active (not archived) projects, by name. */
  projects: DashboardProject[];
  /** Most overdue first. */
  overdueCards: DashboardCard[];
  logBook: DashboardLogBook;
  /** Meetings in the next 7 days, earliest first. */
  meetings: DashboardMeeting[];
  /** Active and invited people, by name. */
  team: DashboardTeamMember[];
  /** Superadmins only. */
  finance: { funds: DashboardFund[] } | null;
  /** Superadmins only. Expense requests waiting, oldest first. */
  approvals: DashboardExpenseRequest[] | null;
  /** Superadmins only. Last 14 days, newest first. */
  recentDocuments: DashboardDocument[] | null;
}

export interface EntityDashboardQuery {
  entity?: DashboardEntityFilter;
}
