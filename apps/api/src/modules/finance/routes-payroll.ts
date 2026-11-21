import { schema, type Db } from "@big-brain/db";
import type { DayKey, MonthKey, PayrollBulkResult, PayrollFundOption, SalaryPaymentMethod } from "@big-brain/types";
import { payrollBulkPayInput, payrollPayInput, payrollQuery } from "@big-brain/validation";
import { and, eq, inArray } from "drizzle-orm";
import type { BatchItem } from "drizzle-orm/batch";
import type { Context } from "hono";
import { Hono } from "hono";
import { auditInsert } from "../../common/audit";
import { apiOrigin } from "../../common/people";
import { conflict, fromZod, invalid, notFound } from "../../common/errors";
import type { Viewer } from "../../common/session";
import { requireLevel } from "../../common/session";
import { parseBody } from "../../common/validate";
import type { AppEnv } from "../../env";
import { newId } from "../../lib/ids";
import { loadPayroll, monthLock, payrollFunds, salariesForMonth } from "./payroll-data";
import { expenseNoSequence } from "./register-numbers";
import { pendingSalaryId } from "./routes-salary";
import { refuseIfClosed } from "./routes-transactions";
import { monthName, monthOfDay, salaryLines, todayDhaka } from "./rules";

// Payroll (finance v2 plan, section 4): the month's table and Mark paid, one or in bulk. Superadmin only.
// A payment, its fund expense, the expense history and the audit row are written in one db.batch().
export const routes = new Hono<AppEnv>();

export const PAYROLL_ONLY = "Payroll is limited to Superadmins. You can see your own salary under My salary.";

routes.get("/v1/finance/payroll", async (c) => {
  requireLevel(c, "superadmin", PAYROLL_ONLY);
  const parsed = payrollQuery.safeParse({ month: c.req.query("month") || undefined });
  if (!parsed.success) throw fromZod(parsed.error);
  const month = parsed.data.month ?? monthOfDay(todayDhaka());
  return c.json(await loadPayroll(c.var.db, apiOrigin(c), month));
});

interface PayOne {
  userId: string;
  name: string;
  grossPoisha: number;
  fund: PayrollFundOption | null;
  expenseNo: string | null;
}

interface PayShared {
  month: MonthKey;
  paidOn: DayKey;
  method: SalaryPaymentMethod;
  note: string | null;
}

/** Refuses a closed salary month or payment day, or a payment day in the future (2 queries at most). */
async function checkDates(db: Db, month: MonthKey, paidOn: DayKey): Promise<void> {
  const lock = await monthLock(db, month);
  if (lock) conflict(lock, { month });
  if (paidOn > todayDhaka()) invalid("The payment date cannot be in the future.", { paidOn: "future" });
  if (monthOfDay(paidOn) !== month) await refuseIfClosed(db, paidOn);
}

/** The payment row, its fund expense with history, and the audit row for one person. */
function payStatements(db: Db, c: Context<AppEnv>, viewer: Viewer, shared: PayShared, one: PayOne, now: number): BatchItem<"sqlite">[] {
  const paymentId = pendingSalaryId(one.userId, shared.month);
  const txnId = one.fund ? newId("txn", now) : null;
  const out: BatchItem<"sqlite">[] = [
    db.insert(schema.salaryPayments).values({
      id: paymentId,
      userId: one.userId,
      month: shared.month,
      grossPoisha: one.grossPoisha,
      deductionsPoisha: 0,
      amountPoisha: one.grossPoisha,
      lines: salaryLines(one.grossPoisha),
      fundId: one.fund?.fundId ?? null,
      budgetHeadId: one.fund?.budgetHeadId ?? null,
      paidOn: shared.paidOn,
      method: shared.method,
      paymentNote: shared.note,
      transactionId: txnId,
      payslipDocumentId: null,
      paidBy: viewer.id,
      paidAt: now,
    }),
  ];
  if (one.fund && txnId) {
    const values = {
      id: txnId,
      fundId: one.fund.fundId,
      budgetHeadId: one.fund.budgetHeadId,
      direction: "expense" as const,
      amountPoisha: one.grossPoisha,
      occurredOn: shared.paidOn,
      description: `Salary, ${monthName(shared.month)}`,
      counterparty: one.name,
      receiptFileId: null,
      projectId: null,
      expenseRequestId: null,
      salaryPaymentId: paymentId,
      expenseNo: one.expenseNo,
      payeeUserId: one.userId,
      receiptRef: null,
      status: "approved" as const,
      enteredBy: viewer.id,
      createdAt: now,
      updatedAt: now,
    };
    out.push(
      db.insert(schema.transactions).values(values),
      db.insert(schema.transactionHistory).values({
        id: newId("txh", now),
        transactionId: txnId,
        action: "created",
        oldValue: null,
        newValue: { direction: "expense", occurredOn: values.occurredOn, budgetHeadId: values.budgetHeadId, description: values.description, counterparty: values.counterparty, amountPoisha: values.amountPoisha, status: "approved", payeeUserId: one.userId, salaryPaymentId: paymentId },
        changedBy: viewer.id,
        changedAt: now,
      }),
    );
  }
  out.push(
    auditInsert(db, c, {
      actorId: viewer.id,
      action: "finance.salary_paid",
      target: { type: "person", id: one.userId, label: one.name },
      details: `Marked the ${monthName(shared.month)} salary paid${one.fund ? ` from ${one.fund.fundName} (${one.fund.budgetHeadName}${one.expenseNo ? `, ${one.expenseNo}` : ""})` : ""}.`,
      metadata: { month: shared.month, method: shared.method, fundId: one.fund?.fundId ?? null, transactionId: txnId },
    }),
  );
  return out;
}

/** People, their salaries for the month and who is already paid (3 queries). */
async function payContext(db: Db, month: MonthKey, userIds: string[]) {
  const [people, salaries, paid] = await Promise.all([
    db.select({ id: schema.users.id, name: schema.users.name, status: schema.users.status }).from(schema.users).where(inArray(schema.users.id, userIds)).all(),
    salariesForMonth(db, month, userIds),
    db.select({ userId: schema.salaryPayments.userId }).from(schema.salaryPayments).where(and(eq(schema.salaryPayments.month, month), inArray(schema.salaryPayments.userId, userIds))).all(),
  ]);
  return { people: new Map(people.map((p) => [p.id, p])), salaries, paid: new Set(paid.map((p) => p.userId)) };
}

const NO_SALARY_FUND = "That fund cannot take salaries. Pick an open fund with an RA salary or Salary category, or leave it empty.";

routes.post("/v1/finance/payroll/:userId/pay", async (c) => {
  const viewer = requireLevel(c, "superadmin", PAYROLL_ONLY);
  const db = c.var.db;
  const userId = c.req.param("userId");
  const input = await parseBody(c, payrollPayInput);
  const ctx = await payContext(db, input.month, [userId]);
  const person = ctx.people.get(userId) ?? notFound("That person");
  await checkDates(db, input.month, input.paidOn);
  if (ctx.paid.has(userId)) conflict(`${person.name} is already paid for ${monthName(input.month)}.`);
  const gross = ctx.salaries.get(userId) ?? invalid(`${person.name} has no salary for ${monthName(input.month)}. Set it on their profile first.`, { userId: "no_salary" });
  let fund: PayrollFundOption | null = null;
  let expenseNo: string | null = null;
  if (input.fundId) {
    const { options, all } = await payrollFunds(db);
    fund = options.find((o) => o.fundId === input.fundId) ?? invalid(NO_SALARY_FUND, { fundId: "no_salary_category" });
    expenseNo = (await expenseNoSequence(db, fund.fundId, all.find((f) => f.id === fund?.fundId)?.code ?? null))();
  }
  const shared: PayShared = { month: input.month, paidOn: input.paidOn, method: input.method, note: input.note || null };
  const batch = payStatements(db, c, viewer, shared, { userId, name: person.name, grossPoisha: gross, fund, expenseNo }, Date.now());
  await db.batch(batch as [BatchItem<"sqlite">, ...BatchItem<"sqlite">[]]);
  return c.json(await loadPayroll(db, apiOrigin(c), input.month));
});

routes.post("/v1/finance/payroll/pay", async (c) => {
  const viewer = requireLevel(c, "superadmin", PAYROLL_ONLY);
  const db = c.var.db;
  const input = await parseBody(c, payrollBulkPayInput);
  await checkDates(db, input.month, input.paidOn);
  const userIds = [...new Set(input.items.map((i) => i.userId))];
  const ctx = await payContext(db, input.month, userIds);
  const needFunds = input.items.some((i) => i.fundId);
  const funds = needFunds ? await payrollFunds(db) : { options: [], all: [] };
  const sequences = new Map<string, () => string | null>();
  const shared: PayShared = { month: input.month, paidOn: input.paidOn, method: input.method, note: input.note || null };
  const result: PayrollBulkResult = { done: [], skipped: [] };
  const batch: BatchItem<"sqlite">[] = [];
  const now = Date.now();
  for (const userId of userIds) {
    const item = input.items.find((i) => i.userId === userId);
    const person = ctx.people.get(userId);
    const gross = ctx.salaries.get(userId);
    if (!person) {
      result.skipped.push({ userId, reason: "Not found." });
      continue;
    }
    if (ctx.paid.has(userId)) {
      result.skipped.push({ userId, reason: `${person.name} is already paid.` });
      continue;
    }
    if (gross === undefined) {
      result.skipped.push({ userId, reason: `${person.name} has no salary set.` });
      continue;
    }
    let fund: PayrollFundOption | null = null;
    let expenseNo: string | null = null;
    if (item?.fundId) {
      fund = funds.options.find((o) => o.fundId === item.fundId) ?? null;
      if (!fund) {
        result.skipped.push({ userId, reason: `${person.name}: ${NO_SALARY_FUND}` });
        continue;
      }
      let next = sequences.get(fund.fundId);
      if (!next) {
        next = await expenseNoSequence(db, fund.fundId, funds.all.find((f) => f.id === fund?.fundId)?.code ?? null);
        sequences.set(fund.fundId, next);
      }
      expenseNo = next();
    }
    batch.push(...payStatements(db, c, viewer, shared, { userId, name: person.name, grossPoisha: gross, fund, expenseNo }, now));
    result.done.push(userId);
  }
  if (batch.length > 0) await db.batch(batch as [BatchItem<"sqlite">, ...BatchItem<"sqlite">[]]);
  return c.json(result);
});
