import { schema, type Db } from "@big-brain/db";
import { monthParam, reopenMonthInput, transactionInput, voidTransactionInput } from "@big-brain/validation";
import type { DayKey, MonthKey } from "@big-brain/types";
import { and, eq, isNull } from "drizzle-orm";
import type { BatchItem } from "drizzle-orm/batch";
import { Hono } from "hono";
import { auditInsert } from "../../common/audit";
import { conflict, fromZod, invalid, notFound } from "../../common/errors";
import { requireLevel } from "../../common/session";
import { parseBody } from "../../common/validate";
import type { AppEnv } from "../../env";
import { newId } from "../../lib/ids";
import { buildMonths, loadTransaction, requireFundRow, SUPERADMIN_ONLY } from "./queries";
import { resolveReceipt } from "./receipts";
import { nextExpenseNo, nextReceiptRef } from "./register-numbers";
import { monthName, monthOfDay, shiftMonth, todayDhaka, windowMonths } from "./rules";

// Transactions and month close or reopen (docs/07-api, "Finance"). Superadmin only.
export const routes = new Hono<AppEnv>();

/** conflict when `day` falls in a closed month. */
export async function refuseIfClosed(db: Db, day: DayKey): Promise<void> {
  const month = monthOfDay(day);
  const row = await db.select({ status: schema.financeMonths.status }).from(schema.financeMonths).where(eq(schema.financeMonths.month, month)).get();
  if (row?.status === "closed") conflict(`${monthName(month)} is closed. A Superadmin must reopen it before its numbers can change.`, { month });
}

type TxnInput = ReturnType<typeof transactionInput.parse>;

interface Checked {
  headId: string | null;
  status: "planned" | "pending" | "approved";
  payeeUserId: string | null;
  /** The payee's name, used when no counterparty was typed. */
  payeeName: string | null;
}

/**
 * Checks a transaction body against the fund and today's date (2 queries at most). Planned
 * expenses may be dated ahead; everything else is today or earlier. A removed category is
 * refused unless the row already used it (`keepHeadId`).
 */
async function checkTransaction(db: Db, fundId: string, input: TxnInput, keepHeadId: string | null = null): Promise<Checked> {
  const status = input.direction === "income" ? "approved" : (input.status ?? "approved");
  if (input.occurredOn > todayDhaka() && status !== "planned") invalid("The date cannot be in the future. Mark the expense as planned to date it ahead.", { occurredOn: "future" });
  let payeeName: string | null = null;
  if (input.payeeUserId) {
    const person = await db.select({ name: schema.users.name }).from(schema.users).where(eq(schema.users.id, input.payeeUserId)).get();
    if (!person) invalid("Pick the payee from people in Big Brain, or type a name.", { payeeUserId: "not_found" });
    payeeName = person.name;
  }
  const payeeUserId = input.payeeUserId || null;
  if (input.direction === "income") return { headId: null, status, payeeUserId, payeeName };
  const head = input.budgetHeadId
    ? await db
        .select({ id: schema.budgetHeads.id, deletedAt: schema.budgetHeads.deletedAt })
        .from(schema.budgetHeads)
        .where(and(eq(schema.budgetHeads.id, input.budgetHeadId), eq(schema.budgetHeads.fundId, fundId)))
        .get()
    : undefined;
  if (!head || (head.deletedAt !== null && head.id !== keepHeadId)) invalid("Pick a category for the expense.", { budgetHeadId: "required" });
  return { headId: head.id, status, payeeUserId, payeeName };
}

function snapshot(t: {
  direction: string;
  occurredOn: string;
  budgetHeadId: string | null;
  description: string;
  counterparty: string | null;
  amountPoisha: number;
  projectId: string | null;
  receiptFileId: string | null;
  status: string;
  payeeUserId: string | null;
  receiptRef: string | null;
}) {
  return {
    direction: t.direction,
    occurredOn: t.occurredOn,
    budgetHeadId: t.budgetHeadId,
    description: t.description,
    counterparty: t.counterparty,
    amountPoisha: t.amountPoisha,
    projectId: t.projectId,
    receiptFileId: t.receiptFileId,
    status: t.status,
    payeeUserId: t.payeeUserId,
    receiptRef: t.receiptRef,
  };
}

routes.post("/v1/funds/:id/transactions", async (c) => {
  const viewer = requireLevel(c, "superadmin", SUPERADMIN_ONLY);
  const db = c.var.db;
  const fund = await requireFundRow(db, c.req.param("id"), notFound);
  const input = await parseBody(c, transactionInput);
  const checked = await checkTransaction(db, fund.id, input);
  await refuseIfClosed(db, input.occurredOn);
  const now = Date.now();
  const receipt = input.receipt ? await resolveReceipt(db, viewer, input.receipt, "fund", now) : null;
  const values = {
    id: newId("txn", now),
    fundId: fund.id,
    budgetHeadId: checked.headId,
    direction: input.direction,
    amountPoisha: input.amountPoisha,
    occurredOn: input.occurredOn,
    description: input.description,
    counterparty: input.counterparty || checked.payeeName,
    receiptFileId: receipt?.fileId ?? null,
    status: checked.status,
    payeeUserId: checked.payeeUserId,
    expenseNo: input.direction === "expense" ? await nextExpenseNo(db, fund.id, fund.code) : null,
    receiptRef: input.receiptRef || (receipt ? await nextReceiptRef(db) : null),
    projectId: input.projectId || null,
    expenseRequestId: null,
    salaryPaymentId: null,
    enteredBy: viewer.id,
    createdAt: now,
    updatedAt: now,
  };
  const batch: BatchItem<"sqlite">[] = [];
  if (receipt?.insert) batch.push(receipt.insert);
  batch.push(
    db.insert(schema.transactions).values(values),
    db.insert(schema.transactionHistory).values({ id: newId("txh", now), transactionId: values.id, action: "created", oldValue: null, newValue: snapshot(values), changedBy: viewer.id, changedAt: now }),
    auditInsert(db, c, {
      actorId: viewer.id,
      action: "finance.transaction_created",
      target: { type: "fund", id: fund.id, label: fund.name },
      details: `Added ${input.direction === "income" ? "income" : `a ${checked.status} expense${values.expenseNo ? ` ${values.expenseNo}` : ""}`} to ${fund.name}: ${input.description}.`,
      metadata: { transactionId: values.id, amountPoisha: input.amountPoisha, status: checked.status },
    }),
  );
  await db.batch(batch as [BatchItem<"sqlite">, ...BatchItem<"sqlite">[]]);
  return c.json(await loadTransaction(db, c, values.id));
});

routes.patch("/v1/transactions/:id", async (c) => {
  const viewer = requireLevel(c, "superadmin", SUPERADMIN_ONLY);
  const db = c.var.db;
  const old = await db.select().from(schema.transactions).where(eq(schema.transactions.id, c.req.param("id"))).get();
  if (!old) notFound("That transaction");
  if (old.voidedAt) conflict("This transaction is voided and can no longer change.");
  await refuseIfClosed(db, old.occurredOn);
  const input = await parseBody(c, transactionInput);
  const checked = await checkTransaction(db, old.fundId, input, old.budgetHeadId);
  await refuseIfClosed(db, input.occurredOn);
  const now = Date.now();
  const receipt = input.receipt ? await resolveReceipt(db, viewer, input.receipt, "fund", now) : null;
  const fund = await requireFundRow(db, old.fundId, notFound);
  // Keep the existing receipt unless a new one is sent; null removes it.
  const receiptFileId = receipt ? receipt.fileId : input.receipt === null ? null : old.receiptFileId;
  const next = {
    direction: input.direction,
    occurredOn: input.occurredOn,
    budgetHeadId: checked.headId,
    description: input.description,
    counterparty: input.counterparty || checked.payeeName,
    amountPoisha: input.amountPoisha,
    projectId: input.projectId || null,
    receiptFileId,
    status: checked.status,
    payeeUserId: checked.payeeUserId,
    expenseNo: old.expenseNo ?? (input.direction === "expense" ? await nextExpenseNo(db, fund.id, fund.code) : null),
    receiptRef: input.receiptRef || old.receiptRef || (receiptFileId ? await nextReceiptRef(db) : null),
  };
  const batch: BatchItem<"sqlite">[] = [];
  if (receipt?.insert) batch.push(receipt.insert);
  batch.push(
    db.update(schema.transactions).set({ ...next, updatedAt: now, updatedBy: viewer.id }).where(eq(schema.transactions.id, old.id)),
    db.insert(schema.transactionHistory).values({ id: newId("txh", now), transactionId: old.id, action: "edited", oldValue: snapshot(old), newValue: snapshot(next), changedBy: viewer.id, changedAt: now }),
    auditInsert(db, c, {
      actorId: viewer.id,
      action: "finance.transaction_edited",
      target: { type: "fund", id: fund.id, label: fund.name },
      details: `Edited ${next.expenseNo ?? "a transaction"} in ${fund.name}: ${input.description}${old.status !== next.status ? `, ${old.status} to ${next.status}` : ""}.`,
      metadata: { transactionId: old.id, oldAmountPoisha: old.amountPoisha, newAmountPoisha: input.amountPoisha, oldStatus: old.status, newStatus: next.status },
    }),
  );
  await db.batch(batch as [BatchItem<"sqlite">, ...BatchItem<"sqlite">[]]);
  return c.json(await loadTransaction(db, c, old.id));
});

routes.post("/v1/transactions/:id/void", async (c) => {
  const viewer = requireLevel(c, "superadmin", SUPERADMIN_ONLY);
  const db = c.var.db;
  const old = await db.select().from(schema.transactions).where(eq(schema.transactions.id, c.req.param("id"))).get();
  if (!old) notFound("That transaction");
  if (old.voidedAt) conflict("This transaction is already voided.");
  const { reason } = await parseBody(c, voidTransactionInput);
  await refuseIfClosed(db, old.occurredOn);
  const fund = await requireFundRow(db, old.fundId, notFound);
  const now = Date.now();
  await db.batch([
    db.update(schema.transactions).set({ status: "void", voidedAt: now, voidedBy: viewer.id, voidReason: reason, updatedAt: now, updatedBy: viewer.id }).where(and(eq(schema.transactions.id, old.id), isNull(schema.transactions.voidedAt))),
    db.insert(schema.transactionHistory).values({ id: newId("txh", now), transactionId: old.id, action: "voided", oldValue: snapshot(old), newValue: { voidReason: reason }, changedBy: viewer.id, changedAt: now }),
    auditInsert(db, c, {
      actorId: viewer.id,
      action: "finance.transaction_voided",
      target: { type: "fund", id: fund.id, label: fund.name },
      details: `Voided a transaction in ${fund.name}: ${reason}`,
      metadata: { transactionId: old.id, voided: true },
    }),
  ]);
  return c.json(await loadTransaction(db, c, old.id));
});

// ---------- Months ----------

routes.get("/v1/finance/months", async (c) => {
  requireLevel(c, "superadmin", SUPERADMIN_ONLY);
  const current = monthOfDay(todayDhaka());
  return c.json(await buildMonths(c.var.db, c, windowMonths(current), current));
});

function parseMonth(raw: string): MonthKey {
  const result = monthParam.safeParse(raw);
  if (!result.success) throw fromZod(result.error);
  const m = Number(raw.slice(5));
  if (m < 1 || m > 12) notFound("That month");
  return raw;
}

/** The first month, from the earliest one with activity up to `before`, that is not closed. */
async function firstOpenBefore(db: Db, month: MonthKey): Promise<MonthKey | null> {
  const [first, monthRows] = await Promise.all([
    db.select({ day: schema.transactions.occurredOn }).from(schema.transactions).orderBy(schema.transactions.occurredOn).limit(1).get(),
    db.select({ month: schema.financeMonths.month, status: schema.financeMonths.status }).from(schema.financeMonths).all(),
  ]);
  const closed = new Set(monthRows.filter((r) => r.status === "closed").map((r) => r.month));
  const starts = [first ? monthOfDay(first.day) : null, ...monthRows.map((r) => r.month)].filter((m): m is MonthKey => m !== null).sort();
  const earliest = starts[0];
  if (!earliest) return null;
  for (let m = earliest, guard = 0; m < month && guard < 600; m = shiftMonth(m, 1), guard++) {
    if (!closed.has(m)) return m;
  }
  return null;
}

routes.post("/v1/finance/months/:month/close", async (c) => {
  const viewer = requireLevel(c, "superadmin", "Only Superadmins can close a month.");
  const db = c.var.db;
  const month = parseMonth(c.req.param("month"));
  const current = monthOfDay(todayDhaka());
  const row = await db.select().from(schema.financeMonths).where(eq(schema.financeMonths.month, month)).get();
  if (row?.status === "closed") conflict(`${monthName(month)} is already closed.`);
  if (month >= current) conflict(`${monthName(month)} has not ended yet. Close it after its last day.`);
  const earlier = await firstOpenBefore(db, month);
  if (earlier) conflict(`Close ${monthName(earlier)} first. Months close in order.`, { month: earlier });
  const now = Date.now();
  await db.batch([
    db
      .insert(schema.financeMonths)
      .values({ month, status: "closed", closedAt: now, closedBy: viewer.id })
      .onConflictDoUpdate({ target: schema.financeMonths.month, set: { status: "closed", closedAt: now, closedBy: viewer.id } }),
    db.insert(schema.financeMonthHistory).values({ id: newId("fmh", now), month, action: "closed", reason: null, actedBy: viewer.id, actedAt: now }),
    auditInsert(db, c, { actorId: viewer.id, action: "finance.month_closed", target: { type: "month", id: month, label: monthName(month) }, details: `Closed ${monthName(month)}.` }),
  ]);
  const [out] = await buildMonths(db, c, [month], current);
  return c.json(out);
});

routes.post("/v1/finance/months/:month/reopen", async (c) => {
  const viewer = requireLevel(c, "superadmin", "Only Superadmins can reopen a month.");
  const db = c.var.db;
  const month = parseMonth(c.req.param("month"));
  const row = await db.select().from(schema.financeMonths).where(eq(schema.financeMonths.month, month)).get();
  if (!row || row.status !== "closed") conflict(`${monthName(month)} is already open.`);
  const { reason } = await parseBody(c, reopenMonthInput);
  const now = Date.now();
  await db.batch([
    db.update(schema.financeMonths).set({ status: "open", reopenedAt: now, reopenedBy: viewer.id, reopenReason: reason }).where(eq(schema.financeMonths.month, month)),
    db.insert(schema.financeMonthHistory).values({ id: newId("fmh", now), month, action: "reopened", reason, actedBy: viewer.id, actedAt: now }),
    auditInsert(db, c, { actorId: viewer.id, action: "finance.month_reopened", target: { type: "month", id: month, label: monthName(month) }, details: `Reopened ${monthName(month)}: ${reason}` }),
  ]);
  const [out] = await buildMonths(db, c, [month], monthOfDay(todayDhaka()));
  return c.json(out);
});
