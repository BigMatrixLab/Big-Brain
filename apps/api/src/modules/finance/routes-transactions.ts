import { schema, type Db } from "@big-brain/db";
import { formatTaka } from "@big-brain/shared";
import { monthParam, reopenMonthInput, transactionInput, voidTransactionInput } from "@big-brain/validation";
import type { DayKey, MonthKey } from "@big-brain/types";
import { and, eq } from "drizzle-orm";
import type { BatchItem } from "drizzle-orm/batch";
import { Hono } from "hono";
import { activityItems } from "../../common/activity";
import { auditInsert } from "../../common/audit";
import { conflict, fromZod, invalid, notFound } from "../../common/errors";
import { kickDispatcher } from "../../common/notify";
import { requireLevel } from "../../common/session";
import { parseBody } from "../../common/validate";
import type { AppEnv } from "../../env";
import { newId } from "../../lib/ids";
import { buildMonths, loadTransaction, nextExpenseNo, requireFundRow, SUPERADMIN_ONLY } from "./queries";
import { resolveReceipt } from "./receipts";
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

/** Checks a transaction body against the fund and today's date; returns the head id for expenses. */
async function checkTransaction(db: Db, fundId: string, input: TxnInput): Promise<string | null> {
  if (input.occurredOn > todayDhaka()) invalid("The date cannot be in the future.", { occurredOn: "future" });
  if (input.direction === "income") return null;
  const head = input.budgetHeadId
    ? await db.select({ id: schema.budgetHeads.id }).from(schema.budgetHeads).where(and(eq(schema.budgetHeads.id, input.budgetHeadId), eq(schema.budgetHeads.fundId, fundId))).get()
    : undefined;
  if (!head) invalid("Pick a budget head for the expense.", { budgetHeadId: "required" });
  return head.id;
}

function snapshot(t: { direction: string; occurredOn: string; budgetHeadId: string | null; description: string; counterparty: string | null; amountPoisha: number; projectId: string | null; receiptFileId: string | null; receiptRef?: string | null }) {
  return {
    receiptRef: t.receiptRef ?? null,
    direction: t.direction,
    occurredOn: t.occurredOn,
    budgetHeadId: t.budgetHeadId,
    description: t.description,
    counterparty: t.counterparty,
    amountPoisha: t.amountPoisha,
    projectId: t.projectId,
    receiptFileId: t.receiptFileId,
  };
}

routes.post("/v1/funds/:id/transactions", async (c) => {
  const viewer = requireLevel(c, "superadmin", SUPERADMIN_ONLY);
  const db = c.var.db;
  const fund = await requireFundRow(db, c.req.param("id"), notFound);
  const input = await parseBody(c, transactionInput);
  const headId = await checkTransaction(db, fund.id, input);
  await refuseIfClosed(db, input.occurredOn);
  const now = Date.now();
  const receipt = input.receipt ? await resolveReceipt(db, viewer, input.receipt, "fund", now) : null;
  const values = {
    id: newId("txn", now),
    fundId: fund.id,
    budgetHeadId: headId,
    direction: input.direction,
    amountPoisha: input.amountPoisha,
    occurredOn: input.occurredOn,
    description: input.description,
    counterparty: input.counterparty || null,
    receiptFileId: receipt?.fileId ?? null,
    receiptRef: input.receiptRef || null,
    projectId: input.projectId || null,
    expenseRequestId: null,
    salaryPaymentId: null,
    // Expenses get the fund's next number, "EXP-HT-007", once the fund has a code.
    expenseNo: input.direction === "expense" ? await nextExpenseNo(db, fund) : null,
    enteredBy: viewer.id,
    createdAt: now,
    updatedAt: now,
  };
  const activity = await activityItems(db, c.env, {
    event: "finance.transaction_recorded",
    actorId: viewer.id,
    text: `recorded ${input.direction === "income" ? "an income" : "an expense"} transaction of ${formatTaka(input.amountPoisha)} in ${fund.name}`,
    place: fund.name,
    link: `/finance/fund/?id=${fund.id}`,
  });
  const batch: BatchItem<"sqlite">[] = [];
  if (receipt?.insert) batch.push(receipt.insert);
  batch.push(
    db.insert(schema.transactions).values(values),
    db.insert(schema.transactionHistory).values({ id: newId("txh", now), transactionId: values.id, action: "created", oldValue: null, newValue: snapshot(values), changedBy: viewer.id, changedAt: now }),
    auditInsert(db, c, {
      actorId: viewer.id,
      action: "finance.transaction_created",
      target: { type: "fund", id: fund.id, label: fund.name },
      details: `Added ${input.direction === "income" ? "income" : "an expense"} to ${fund.name}: ${input.description}.`,
      metadata: { transactionId: values.id, amountPoisha: input.amountPoisha },
    }),
    ...activity,
  );
  await db.batch(batch as [BatchItem<"sqlite">, ...BatchItem<"sqlite">[]]);
  kickDispatcher(c.env, c.executionCtx);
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
  const headId = await checkTransaction(db, old.fundId, input);
  await refuseIfClosed(db, input.occurredOn);
  const now = Date.now();
  const receipt = input.receipt ? await resolveReceipt(db, viewer, input.receipt, "fund", now) : null;
  const next = {
    direction: input.direction,
    occurredOn: input.occurredOn,
    budgetHeadId: headId,
    description: input.description,
    counterparty: input.counterparty || null,
    amountPoisha: input.amountPoisha,
    projectId: input.projectId || null,
    // Keep the existing receipt unless a new one is sent.
    receiptFileId: receipt ? receipt.fileId : old.receiptFileId,
    receiptRef: input.receiptRef === undefined ? old.receiptRef : input.receiptRef || null,
  };
  const fund = await requireFundRow(db, old.fundId, notFound);
  // Income turned into an expense gets a number; a number once given is kept.
  const expenseNo = old.expenseNo ?? (input.direction === "expense" ? await nextExpenseNo(db, fund) : null);
  const activity = await activityItems(db, c.env, {
    event: "finance.transaction_edited",
    actorId: viewer.id,
    text: `edited a transaction of ${formatTaka(input.amountPoisha)} in ${fund.name}`,
    place: fund.name,
    link: `/finance/fund/?id=${fund.id}`,
  });
  const batch: BatchItem<"sqlite">[] = [];
  if (receipt?.insert) batch.push(receipt.insert);
  batch.push(
    db.update(schema.transactions).set({ ...next, expenseNo, updatedAt: now, updatedBy: viewer.id }).where(eq(schema.transactions.id, old.id)),
    db.insert(schema.transactionHistory).values({ id: newId("txh", now), transactionId: old.id, action: "edited", oldValue: snapshot(old), newValue: snapshot(next), changedBy: viewer.id, changedAt: now }),
    auditInsert(db, c, {
      actorId: viewer.id,
      action: "finance.transaction_edited",
      target: { type: "fund", id: fund.id, label: fund.name },
      details: `Edited a transaction in ${fund.name}: ${input.description}.`,
      metadata: { transactionId: old.id, oldAmountPoisha: old.amountPoisha, newAmountPoisha: input.amountPoisha },
    }),
    ...activity,
  );
  await db.batch(batch as [BatchItem<"sqlite">, ...BatchItem<"sqlite">[]]);
  kickDispatcher(c.env, c.executionCtx);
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
    db.update(schema.transactions).set({ voidedAt: now, voidedBy: viewer.id, voidReason: reason, updatedAt: now, updatedBy: viewer.id }).where(eq(schema.transactions.id, old.id)),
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
  const activity = await activityItems(db, c.env, { event: "finance.month_closed", actorId: viewer.id, text: `closed ${monthName(month)}`, place: "Finance", link: "/finance/" });
  await db.batch([
    db
      .insert(schema.financeMonths)
      .values({ month, status: "closed", closedAt: now, closedBy: viewer.id })
      .onConflictDoUpdate({ target: schema.financeMonths.month, set: { status: "closed", closedAt: now, closedBy: viewer.id } }),
    db.insert(schema.financeMonthHistory).values({ id: newId("fmh", now), month, action: "closed", reason: null, actedBy: viewer.id, actedAt: now }),
    auditInsert(db, c, { actorId: viewer.id, action: "finance.month_closed", target: { type: "month", id: month, label: monthName(month) }, details: `Closed ${monthName(month)}.` }),
    ...activity,
  ]);
  kickDispatcher(c.env, c.executionCtx);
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
  const activity = await activityItems(db, c.env, { event: "finance.month_reopened", actorId: viewer.id, text: `reopened ${monthName(month)}`, place: "Finance", link: "/finance/" });
  await db.batch([
    db.update(schema.financeMonths).set({ status: "open", reopenedAt: now, reopenedBy: viewer.id, reopenReason: reason }).where(eq(schema.financeMonths.month, month)),
    db.insert(schema.financeMonthHistory).values({ id: newId("fmh", now), month, action: "reopened", reason, actedBy: viewer.id, actedAt: now }),
    auditInsert(db, c, { actorId: viewer.id, action: "finance.month_reopened", target: { type: "month", id: month, label: monthName(month) }, details: `Reopened ${monthName(month)}: ${reason}` }),
    ...activity,
  ]);
  kickDispatcher(c.env, c.executionCtx);
  const [out] = await buildMonths(db, c, [month], monthOfDay(todayDhaka()));
  return c.json(out);
});
