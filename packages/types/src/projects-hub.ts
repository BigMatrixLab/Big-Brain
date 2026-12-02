import type { EntityId, PersonRef } from "./core";
import type { DayKey, ExpenseRequestStatus, FundStatus, FundType } from "./finance";
import type { LeavePart } from "./leave";

// Types for the project hub (docs/01-product/connected-plan.md, Phase 2): the Money tab, team
// availability and the Log Book tab. Money is integer poisha.

/** The approved funding call that opened the project's fund. Shown to Superadmins only. */
export interface ProjectOrigin {
  fundCallId: string;
  title: string;
}

/** One fund that pays for the project. */
export interface ProjectMoneyFund {
  id: string;
  name: string;
  code: string | null;
  type: FundType;
  entityId: EntityId;
  status: FundStatus;
  /** The amount agreed for the fund (the award). */
  awardPoisha: number;
  receivedPoisha: number;
  spentPoisha: number;
  /** Award minus spent: what is left of the award. */
  remainingPoisha: number;
  /** Received minus spent: the cash in hand. */
  balancePoisha: number;
}

/** An expense request made for the project. */
export interface ProjectMoneyRequest {
  id: string;
  reference: string;
  purpose: string;
  amountPoisha: number;
  status: ExpenseRequestStatus;
  requester: PersonRef;
  expenseDate: DayKey;
  submittedAt: string;
}

/** The project's Money tab. Superadmin only. Totals add up the linked funds. */
export interface ProjectMoney {
  funds: ProjectMoneyFund[];
  awardPoisha: number;
  receivedPoisha: number;
  spentPoisha: number;
  remainingPoisha: number;
  balancePoisha: number;
  /** Newest first, at most 200. */
  requests: ProjectMoneyRequest[];
  /** Requests waiting for a decision and approved but not yet paid, in poisha. */
  pendingPoisha: number;
  approvedUnpaidPoisha: number;
}

/** One block of a member's leave inside the range. Type and reason only for Superadmins and the person. */
export interface ProjectLeaveBlock {
  id: string;
  startOn: DayKey;
  endOn: DayKey;
  part: LeavePart;
  halfDays: number;
  /** Pending shows to Superadmins only. */
  status: "approved" | "pending";
  /** True when type and reason are left out ("On leave"). */
  redacted: boolean;
  type?: { id: string; name: string; code: string };
  reason?: string;
}

export interface ProjectMemberAvailability {
  person: PersonRef;
  blocks: ProjectLeaveBlock[];
  /** Working days (Sunday to Thursday, not holidays) in the range with approved leave. */
  leaveDays: DayKey[];
}

/** GET /v1/projects/:id/availability: who in the team is off between two days. */
export interface ProjectAvailability {
  from: DayKey;
  to: DayKey;
  memberCount: number;
  /** Members with at least one approved leave day in the range. */
  offCount: number;
  members: ProjectMemberAvailability[];
}

/** A Log Book line that names one or more of the project's cards. */
export interface ProjectLogbookMention {
  person: PersonRef;
  /** The Sunday that starts the Log Book week, "2026-11-15". */
  weekId: string;
  lineId: string;
  line: string;
  /** Card references found in the line: ["SCR-42"]. */
  references: string[];
  submittedAt: string;
}

/** GET /v1/projects/:id/logbook-mentions. Submitted entries only, newest week first. */
export interface ProjectLogbookMentions {
  weeks: number;
  /** The oldest week looked at. */
  fromWeekId: string;
  items: ProjectLogbookMention[];
}

export interface ProjectAvailabilityQuery {
  from: DayKey;
  to: DayKey;
}

export interface ProjectLogbookMentionsQuery {
  /** Default 4, at most 12. */
  weeks?: number;
}
