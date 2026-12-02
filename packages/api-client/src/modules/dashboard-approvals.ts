import type { ApprovalItem, HomeApprovals, Person } from "@big-brain/types";
import { personRef } from "../mock/fixtures";
import { hasLevel } from "../mock/transport";
import { mockPendingExpenseRequests } from "./finance";
import { mockClosingCalls } from "./fund-tracker";
import { MOCK_TODAY, state, typeOf } from "./leave-mock";

/** Most rows Home's approvals inbox lists, as on the server (apps/api/src/modules/dashboards/approvals.ts). */
const INBOX_LIMIT = 10;
const FUND_DEADLINE_DAYS = 7;

/**
 * Home's approvals inbox in the mock, with the server's rules: Superadmins see waiting expense requests, pending
 * leave requests and funding calls closing within 7 days; anyone else sees only their own closing calls and gets
 * null when they have none. Requests oldest first, then calls by deadline. Reads the finance, leave and Fund tracker mocks.
 */
export function mockHomeApprovals(who: Person): HomeApprovals | null {
  const superadmin = hasLevel("superadmin", who);
  const expenses = superadmin ? mockPendingExpenseRequests() : [];
  const leave = superadmin ? state().requests.filter((r) => r.status === "pending").sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id)) : [];
  const calls = mockClosingCalls(MOCK_TODAY, FUND_DEADLINE_DAYS, superadmin ? undefined : who.id);
  if (!superadmin && calls.length === 0) return null;
  const requests: (ApprovalItem & { submittedAt: string })[] = [
    ...expenses.map((e) => ({ kind: "expense" as const, ...e })),
    ...leave.map((r) => ({
      kind: "leave" as const,
      id: r.id,
      requester: personRef(r.userId),
      typeName: typeOf(r.typeId)?.name ?? "Leave",
      from: r.startOn,
      to: r.endOn,
      days: r.halfDays / 2,
      submittedAt: r.createdAt,
    })),
  ].sort((a, b) => a.submittedAt.localeCompare(b.submittedAt));
  return {
    count: expenses.length + leave.length + calls.length,
    expenseCount: expenses.length,
    totalPoisha: expenses.reduce((sum, r) => sum + r.amountPoisha, 0),
    waiting: expenses.slice(0, 3),
    items: [...requests, ...calls.map((c) => ({ kind: "fund_deadline" as const, ...c }))].slice(0, INBOX_LIMIT),
  };
}
