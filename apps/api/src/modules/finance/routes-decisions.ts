import { schema, type Db } from "@big-brain/db";
import { formatTaka } from "@big-brain/shared";
import { markPaidInput, rejectRequestInput } from "@big-brain/validation";
import { and, eq, isNull } from "drizzle-orm";
import type { BatchItem } from "drizzle-orm/batch";
import { Hono } from "hono";
import type { Context } from "hono";
import { activityItems } from "../../common/activity";
import { auditInsert } from "../../common/audit";
import { conflict, forbidden, invalid, notFound } from "../../common/errors";
import { kickDispatcher, notifyItems } from "../../common/notify";
import { requireLevel, type Viewer } from "../../common/session";
import { parseBody } from "../../common/validate";
import type { AppEnv } from "../../env";
import { newId } from "../../lib/ids";
import { loadRequests, nextExpenseNo, type RequestRow } from "./queries";
import { nextRequestStatus, todayDhaka, type RequestAction } from "./rules";
import { refuseIfClosed } from "./routes-transactions";

// Superadmin decisions on expense requests: approve, reject, mark paid (docs/07-api, "Finance").
export const routes = new Hono<AppEnv>();

const req = schema.expenseRequests;
const DECIDE_MESSAGE = "Only Superadmins can decide on expense requests.";

async function decidableRow(db: Db, id: string, action: RequestAction): Promise<RequestRow> {
  const row = await db.select().from(req).where(and(eq(req.id, id), isNull(req.deletedAt))).get();
  if (!row) notFound("That expense request");
  if (!nextRequestStatus(row.status, action)) conflict(`${row.reference} is already ${row.status}. Reload to see its latest status.`);
  return row;
}

/** Email, push and in-app notice to the requester about a decision. */
function tellRequester(db: Db, c: Context<AppEnv>, viewer: Viewer, row: RequestRow, kind: "expense_approved" | "expense_rejected" | "expense_paid", verb: string, extra?: string) {
  const amount = formatTaka(row.amountPoisha);
  const title = `${viewer.name} ${verb} your expense request for ${amount}`;
  const link = `/finance/requests/?id=${row.id}`;
  return notifyItems(db, c.env, {
    recipientIds: [row.requesterId],
    kind,
    title,
    body: extra ?? row.purpose,
    link,
    actorId: viewer.id,
    email: { subject: `${row.reference} ${verb}`, text: `${title}.\n\n${row.purpose}${extra ? `\n\n${extra}` : ""}\n\nOpen it: ${c.env.APP_URL ?? ""}${link}\n` },
    push: true,
  });
}

/** Superadmin activity row for a decision. Names the requester, not the actor (up to 4 queries). */
async function decisionActivity(db: Db, c: Context<AppEnv>, viewer: Viewer, row: RequestRow, event: "finance.expense_approved" | "finance.expense_rejected", verb: string, requesterName: string) {
  return activityItems(db, c.env, {
    event,
    actorId: viewer.id,
    text: `${verb} ${requesterName}'s expense request of ${formatTaka(row.amountPoisha)}`,
    place: "Expense requests",
    link: `/finance/requests/?id=${row.id}`,
  });
}

async function requesterName(db: Db, id: string): Promise<string> {
  return (await db.select({ name: schema.users.name }).from(schema.users).where(eq(schema.users.id, id)).get())?.name ?? "someone";
}

routes.post("/v1/expense-requests/:id/approve", async (c) => {
  const viewer = requireLevel(c, "superadmin", DECIDE_MESSAGE);
  const db = c.var.db;
  const row = await decidableRow(db, c.req.param("id"), "approve");
  if (row.requesterId === viewer.id) forbidden("You cannot approve your own request. Another Superadmin must.");
  const now = Date.now();
  const notify = await tellRequester(db, c, viewer, row, "expense_approved", "approved");
  const activity = await decisionActivity(db, c, viewer, row, "finance.expense_approved", "approved", await requesterName(db, row.requesterId));
  await db.batch([
    db.update(req).set({ status: "approved", decidedBy: viewer.id, decidedAt: now }).where(and(eq(req.id, row.id), eq(req.status, "pending"))),
    db.insert(schema.expenseRequestHistory).values({ id: newId("erh", now), expenseRequestId: row.id, action: "approved", actorId: viewer.id, comment: null, at: now }),
    auditInsert(db, c, { actorId: viewer.id, action: "finance.expense_decided", target: { type: "expense", id: row.id, label: row.reference }, details: `Approved expense request ${row.reference}.`, metadata: { decision: "approved" } }),
    ...notify,
    ...activity,
  ]);
  kickDispatcher(c.env, c.executionCtx);
  const [out] = await loadRequests(db, c, eq(req.id, row.id));
  return c.json(out);
});

routes.post("/v1/expense-requests/:id/reject", async (c) => {
  const viewer = requireLevel(c, "superadmin", DECIDE_MESSAGE);
  const db = c.var.db;
  const row = await decidableRow(db, c.req.param("id"), "reject");
  const { reason } = await parseBody(c, rejectRequestInput);
  const now = Date.now();
  const notify = await tellRequester(db, c, viewer, row, "expense_rejected", "rejected", `Reason: ${reason}`);
  const activity = await decisionActivity(db, c, viewer, row, "finance.expense_rejected", "rejected", await requesterName(db, row.requesterId));
  await db.batch([
    db.update(req).set({ status: "rejected", decidedBy: viewer.id, decidedAt: now, rejectionReason: reason }).where(and(eq(req.id, row.id), eq(req.status, "pending"))),
    db.insert(schema.expenseRequestHistory).values({ id: newId("erh", now), expenseRequestId: row.id, action: "rejected", actorId: viewer.id, comment: reason, at: now }),
    auditInsert(db, c, { actorId: viewer.id, action: "finance.expense_decided", target: { type: "expense", id: row.id, label: row.reference }, details: `Rejected expense request ${row.reference}: ${reason}`, metadata: { decision: "rejected" } }),
    ...notify,
    ...activity,
  ]);
  kickDispatcher(c.env, c.executionCtx);
  const [out] = await loadRequests(db, c, eq(req.id, row.id));
  return c.json(out);
});

routes.post("/v1/expense-requests/:id/mark-paid", async (c) => {
  const viewer = requireLevel(c, "superadmin", DECIDE_MESSAGE);
  const db = c.var.db;
  const row = await decidableRow(db, c.req.param("id"), "markPaid");
  // Pay now: a pending request is approved and paid in one step, under the same rule as approving.
  const payNow = row.status === "pending";
  if (payNow && row.requesterId === viewer.id) forbidden("You cannot pay your own request. Another Superadmin must approve it.");
  const input = await parseBody(c, markPaidInput);
  const fund = await db.select().from(schema.funds).where(eq(schema.funds.id, input.fundId)).get();
  if (!fund) invalid("Pick the fund it was paid from.", { fundId: "required" });
  const head = await db.select().from(schema.budgetHeads).where(and(eq(schema.budgetHeads.id, input.budgetHeadId), eq(schema.budgetHeads.fundId, fund.id))).get();
  if (!head) invalid("Pick a budget head in that fund.", { budgetHeadId: "required" });
  const today = todayDhaka();
  await refuseIfClosed(db, today);
  const requester = await db.select({ name: schema.users.name }).from(schema.users).where(eq(schema.users.id, row.requesterId)).get();
  const now = Date.now();
  const txnId = newId("txn", now);
  const description = `${row.reference} ${row.purpose}`;
  const notify = await tellRequester(db, c, viewer, row, "expense_paid", payNow ? "approved and paid" : "marked as paid", `Paid from ${fund.name}, ${head.name}.`);
  const activity = await activityItems(db, c.env, {
    event: "finance.expense_paid",
    actorId: viewer.id,
    text: `${payNow ? "approved and paid" : "marked as paid"} ${requester?.name ?? "someone"}'s expense request of ${formatTaka(row.amountPoisha)} from ${fund.name}`,
    place: fund.name,
    link: `/finance/requests/?id=${row.id}`,
  });
  const batch: BatchItem<"sqlite">[] = [
    db.insert(schema.transactions).values({
      id: txnId,
      fundId: fund.id,
      budgetHeadId: head.id,
      direction: "expense",
      amountPoisha: row.amountPoisha,
      occurredOn: today,
      description,
      counterparty: requester?.name ?? null,
      receiptFileId: row.receiptFileId,
      projectId: row.projectId,
      expenseRequestId: row.id,
      salaryPaymentId: null,
      expenseNo: await nextExpenseNo(db, fund),
      receiptRef: row.reference,
      enteredBy: viewer.id,
      createdAt: now,
      updatedAt: now,
    }),
    db.insert(schema.transactionHistory).values({
      id: newId("txh", now),
      transactionId: txnId,
      action: "created",
      oldValue: null,
      newValue: { direction: "expense", occurredOn: today, budgetHeadId: head.id, description, amountPoisha: row.amountPoisha, expenseRequestId: row.id },
      changedBy: viewer.id,
      changedAt: now,
    }),
    db
      .update(req)
      .set({ status: "paid", fundId: fund.id, budgetHeadId: head.id, transactionId: txnId, paidBy: viewer.id, paidAt: now, ...(payNow ? { decidedBy: viewer.id, decidedAt: now } : {}) })
      .where(and(eq(req.id, row.id), eq(req.status, row.status))),
    ...(payNow ? [db.insert(schema.expenseRequestHistory).values({ id: newId("erh", now), expenseRequestId: row.id, action: "approved", actorId: viewer.id, comment: null, at: now })] : []),
    db.insert(schema.expenseRequestHistory).values({ id: newId("erh", now), expenseRequestId: row.id, action: "paid", actorId: viewer.id, comment: `${fund.name}, ${head.name}`, at: now }),
    auditInsert(db, c, {
      actorId: viewer.id,
      action: "finance.expense_decided",
      target: { type: "expense", id: row.id, label: row.reference },
      details: payNow ? `Approved and paid expense request ${row.reference} from ${fund.name}.` : `Marked expense request ${row.reference} as paid from ${fund.name}.`,
      metadata: { decision: "paid", payNow, transactionId: txnId, fundId: fund.id, budgetHeadId: head.id },
    }),
    ...notify,
    ...activity,
  ];
  await db.batch(batch as [BatchItem<"sqlite">, ...BatchItem<"sqlite">[]]);
  kickDispatcher(c.env, c.executionCtx);
  const [out] = await loadRequests(db, c, eq(req.id, row.id));
  return c.json(out);
});
