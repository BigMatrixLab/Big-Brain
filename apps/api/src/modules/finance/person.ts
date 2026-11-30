import { schema, type Db } from "@big-brain/db";
import { formatTaka } from "@big-brain/shared";
import type { ExpenseAccount, OffboardingRequest, PersonMoney } from "@big-brain/types";
import { and, eq, isNull } from "drizzle-orm";
import type { BatchItem } from "drizzle-orm/batch";
import type { Context } from "hono";
import { auditInsert } from "../../common/audit";
import { invalid } from "../../common/errors";
import { newId } from "../../lib/ids";
import type { AppEnv } from "../../env";
import { loadRequests } from "./queries";
import { buildAccount } from "./routes-accounts";
import { nextRequestStatus } from "./rules";

/*
 * Exported services of the finance module for the person hub. Never includes salary.
 * Superadmin or the person: callers decide who may see these.
 */

const req = schema.expenseRequests;

/** A person's expense requests (newest first) and member account totals by project (3 queries). */
export async function personMoney(c: Context<AppEnv>, db: Db, userId: string): Promise<PersonMoney> {
  const [requests, account] = await Promise.all([loadRequests(db, c, and(eq(req.requesterId, userId), isNull(req.deletedAt))), buildAccount(db, c, eq(req.requesterId, userId))]);
  return { requests: requests.sort((a, b) => b.submittedAt.localeCompare(a.submittedAt)), account };
}

/** Member account totals only (2 queries). */
export async function memberAccountOf(c: Context<AppEnv>, db: Db, userId: string): Promise<ExpenseAccount> {
  return buildAccount(db, c, eq(req.requesterId, userId));
}

/** A person's pending expense requests, for the offboarding sheet (1 query). */
export async function pendingExpenseRequestsOf(db: Db, userId: string): Promise<OffboardingRequest[]> {
  const rows = await db.select().from(req).where(and(eq(req.requesterId, userId), eq(req.status, "pending"), isNull(req.deletedAt))).all();
  return rows.map((r) => ({ kind: "expense" as const, id: r.id, label: `${r.reference} ${r.purpose}`, amountPoisha: r.amountPoisha }));
}

export interface ExpenseDecision {
  id: string;
  action: "approve" | "reject" | "cancel";
  note?: string;
}

/**
 * Batch statements that decide a person's pending expense requests during offboarding: approve (the money
 * becomes due in their member account), reject with a reason, or withdraw. History and audit rows included.
 * The requester is not notified: they are leaving (1 query).
 */
export async function decideExpenseItems(
  c: Context<AppEnv>,
  db: Db,
  input: { personId: string; actorId: string; decisions: readonly ExpenseDecision[]; now: number },
): Promise<{ items: BatchItem<"sqlite">[]; lines: string[] }> {
  if (input.decisions.length === 0) return { items: [], lines: [] };
  const pending = new Map((await db.select().from(req).where(and(eq(req.requesterId, input.personId), eq(req.status, "pending"), isNull(req.deletedAt))).all()).map((r) => [r.id, r]));
  const items: BatchItem<"sqlite">[] = [];
  const lines: string[] = [];
  const seen = new Set<string>();
  for (const d of input.decisions) {
    const row = pending.get(d.id);
    if (!row || !nextRequestStatus(row.status, d.action === "cancel" ? "withdraw" : d.action)) invalid("One of the expense requests is not pending any more. Reload the list.", { id: d.id });
    if (seen.has(d.id)) invalid("A request can only be listed once.", { id: d.id });
    seen.add(d.id);
    const amount = formatTaka(row.amountPoisha);
    const target = { type: "expense" as const, id: row.id, label: row.reference };
    const history = (action: "approved" | "rejected" | "withdrawn", comment: string | null) =>
      db.insert(schema.expenseRequestHistory).values({ id: newId("erh", input.now), expenseRequestId: row.id, action, actorId: input.actorId, comment, at: input.now });
    if (d.action === "approve") {
      items.push(
        db.update(req).set({ status: "approved", decidedBy: input.actorId, decidedAt: input.now }).where(and(eq(req.id, row.id), eq(req.status, "pending"))),
        history("approved", null),
        auditInsert(db, c, { actorId: input.actorId, action: "finance.expense_decided", target, details: `Approved expense request ${row.reference} (${amount}) during offboarding.`, metadata: { decision: "approved", offboarding: true } }),
      );
      lines.push(`${row.reference} approved (${amount})`);
    } else if (d.action === "reject") {
      const reason = d.note?.trim() || "Closed when the account was offboarded";
      items.push(
        db.update(req).set({ status: "rejected", decidedBy: input.actorId, decidedAt: input.now, rejectionReason: reason }).where(and(eq(req.id, row.id), eq(req.status, "pending"))),
        history("rejected", reason),
        auditInsert(db, c, { actorId: input.actorId, action: "finance.expense_decided", target, details: `Rejected expense request ${row.reference} during offboarding: ${reason}`, metadata: { decision: "rejected", offboarding: true } }),
      );
      lines.push(`${row.reference} rejected`);
    } else {
      items.push(
        db.update(req).set({ deletedAt: input.now, deletedBy: input.actorId }).where(and(eq(req.id, row.id), eq(req.status, "pending"))),
        history("withdrawn", d.note?.trim() || null),
      );
      lines.push(`${row.reference} withdrawn`);
    }
  }
  return { items, lines };
}
