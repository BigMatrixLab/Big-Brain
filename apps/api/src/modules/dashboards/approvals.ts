import type { Db } from "@big-brain/db";
import type { ApprovalItem, HomeApprovals } from "@big-brain/types";
import { isSuperadmin } from "../../common/permissions";
import type { Viewer } from "../../common/session";
import { pendingApprovals } from "../finance/service";
import { closingFundCalls } from "../fund-tracker/service";
import { pendingLeaveForInbox } from "../leave/inbox";

/** Most rows Home's approvals inbox lists. */
export const INBOX_LIMIT = 10;
/** Funding calls close within this many days to show up. */
export const FUND_DEADLINE_DAYS = 7;
/** Expense requests the older `waiting` field keeps. */
const WAITING_LIMIT = 3;

/**
 * Home's one approvals inbox (GET /v1/me/home `approvals`). Superadmins see waiting expense requests, pending
 * leave requests and funding calls closing within 7 days; anyone else sees only their own closing calls, and
 * null when they have none. Requests come oldest first, then calls by deadline. About 10 queries.
 */
export async function homeApprovals(db: Db, viewer: Viewer, origin: string, today: string): Promise<HomeApprovals | null> {
  const superadmin = isSuperadmin(viewer);
  const [expenses, leave, calls] = await Promise.all([
    superadmin ? pendingApprovals(db, INBOX_LIMIT, origin) : Promise.resolve(null),
    superadmin ? pendingLeaveForInbox(db, origin, INBOX_LIMIT) : Promise.resolve(null),
    closingFundCalls(db, { today, withinDays: FUND_DEADLINE_DAYS, ...(superadmin ? {} : { ownerId: viewer.id }) }),
  ]);
  if (!superadmin && calls.length === 0) return null;

  const requests: ApprovalItem[] = [
    ...(expenses?.waiting.map((e) => ({ kind: "expense" as const, ...e })) ?? []),
    ...(leave?.items ?? []),
  ].sort((a, b) => ("submittedAt" in a && "submittedAt" in b ? a.submittedAt.localeCompare(b.submittedAt) : 0));
  const deadlines: ApprovalItem[] = calls.map((c) => ({ kind: "fund_deadline" as const, ...c }));
  return {
    count: (expenses?.count ?? 0) + (leave?.count ?? 0) + calls.length,
    expenseCount: expenses?.count ?? 0,
    totalPoisha: expenses?.totalPoisha ?? 0,
    waiting: expenses?.waiting.slice(0, WAITING_LIMIT) ?? [],
    items: [...requests, ...deadlines].slice(0, INBOX_LIMIT),
  };
}
