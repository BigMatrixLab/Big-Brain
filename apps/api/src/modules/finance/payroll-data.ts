import { schema, type Db } from "@big-brain/db";
import type { EntityId, MonthKey, Payroll, PayrollFundOption, PayrollRow, Person } from "@big-brain/types";
import { dhakaDayKey, lastDayOfMonth, payrollTotals, salaryCategoryOf } from "@big-brain/shared";
import { and, eq, inArray, isNull, lte, ne } from "drizzle-orm";
import { loadPeople } from "../../common/people";
import { monthName, monthOfDay } from "./rules";

/*
 * Reads for Finance payroll (finance v2 plan, section 4). One month's payroll is about ten
 * D1 queries however many people there are. Salary amounts are never written to any log.
 */

export type PaymentRow = typeof schema.salaryPayments.$inferSelect;
type FundRow = typeof schema.funds.$inferSelect;

/** The fixed monthly salary in force on `day` for each person (one query). Replaced rows are skipped. */
export async function salariesOn(db: Db, day: string, userIds?: readonly string[]): Promise<Map<string, number>> {
  const s = schema.salaries;
  const rows = await db
    .select({ userId: s.userId, monthly: s.monthlyPoisha, from: s.effectiveFrom })
    .from(s)
    .where(and(lte(s.effectiveFrom, day), isNull(s.deletedAt), userIds ? inArray(s.userId, [...userIds]) : undefined))
    .all();
  const latest = new Map<string, { monthly: number; from: string }>();
  for (const r of rows) {
    const had = latest.get(r.userId);
    if (!had || r.from > had.from) latest.set(r.userId, { monthly: r.monthly, from: r.from });
  }
  return new Map([...latest].map(([id, v]) => [id, v.monthly]));
}

/** The salary in force for a month (on its last day). */
export function salariesForMonth(db: Db, month: MonthKey, userIds?: readonly string[]): Promise<Map<string, number>> {
  return salariesOn(db, lastDayOfMonth(month), userIds);
}

/** The letterhead entity for a person: Lab when they belong to both, as My salary shows it. */
export function payslipEntity(person: Pick<Person, "entityIds">): EntityId {
  return [...person.entityIds].sort()[0] ?? "solutions";
}

/** Why a month is locked, or null when it is open (one query). */
export async function monthLock(db: Db, month: MonthKey): Promise<string | null> {
  const row = await db.select({ status: schema.financeMonths.status }).from(schema.financeMonths).where(eq(schema.financeMonths.month, month)).get();
  return row?.status === "closed" ? closedMessage(month) : null;
}

export function closedMessage(month: MonthKey): string {
  return `${monthName(month)} is closed, so its payroll is locked. A Superadmin can reopen it from Finance, Months, with a reason.`;
}

/** Funds payroll can charge: not closed, with an RA salary or Salary category (3 queries). Also returns every fund row. */
export async function payrollFunds(db: Db): Promise<{ options: PayrollFundOption[]; all: FundRow[] }> {
  const [all, heads, ras] = await Promise.all([
    db.select().from(schema.funds).all(),
    db.select({ id: schema.budgetHeads.id, fundId: schema.budgetHeads.fundId, name: schema.budgetHeads.name }).from(schema.budgetHeads).where(isNull(schema.budgetHeads.deletedAt)).all(),
    db.select({ fundId: schema.fundPeople.fundId, userId: schema.fundPeople.userId }).from(schema.fundPeople).where(eq(schema.fundPeople.role, "ra")).orderBy(schema.fundPeople.position).all(),
  ]);
  const options: PayrollFundOption[] = [];
  for (const f of [...all].sort((a, b) => a.name.localeCompare(b.name))) {
    if (f.status === "closed") continue;
    const head = salaryCategoryOf(heads.filter((h) => h.fundId === f.id));
    if (!head) continue;
    options.push({
      fundId: f.id,
      fundName: f.name,
      fundCode: f.code,
      entityId: f.entityScope as EntityId,
      budgetHeadId: head.id,
      budgetHeadName: head.name,
      raIds: ras.filter((r) => r.fundId === f.id).map((r) => r.userId),
    });
  }
  return { options, all };
}

/** The first fund a person is an assigned RA on, if any. */
export function suggestedFundFor(userId: string, options: readonly PayrollFundOption[]): string | null {
  return options.find((o) => o.raIds.includes(userId))?.fundId ?? null;
}

/** Whether a person belongs on a month's payroll: active and joined by the month's end, or already paid for it. */
export function onPayroll(person: Person, month: MonthKey, paid: boolean): boolean {
  if (paid) return true;
  return person.status === "active" && monthOfDay(dhakaDayKey(Date.parse(person.joinedAt))) <= month;
}

/** One month's payroll as the page shows it (about ten queries). */
export async function loadPayroll(db: Db, origin: string, month: MonthKey): Promise<Payroll> {
  const [people, salaries, payments, funds, lockReason] = await Promise.all([
    loadPeople(db, origin),
    salariesForMonth(db, month),
    db.select().from(schema.salaryPayments).where(eq(schema.salaryPayments.month, month)).all(),
    payrollFunds(db),
    monthLock(db, month),
  ]);
  const docIds = payments.map((p) => p.payslipDocumentId).filter((v): v is string => !!v);
  const txnIds = payments.map((p) => p.transactionId).filter((v): v is string => !!v);
  const [docs, txns] = await Promise.all([
    docIds.length
      ? db.select({ id: schema.documents.id, ref: schema.documents.referenceNo }).from(schema.documents).where(and(inArray(schema.documents.id, docIds), ne(schema.documents.status, "revoked"))).all()
      : Promise.resolve([]),
    txnIds.length
      ? db
          .select({ id: schema.transactions.id, expenseNo: schema.transactions.expenseNo, headId: schema.transactions.budgetHeadId, voidedAt: schema.transactions.voidedAt })
          .from(schema.transactions)
          .where(inArray(schema.transactions.id, txnIds))
          .all()
      : Promise.resolve([]),
  ]);
  const headIds = txns.map((t) => t.headId).filter((v): v is string => !!v);
  const heads = headIds.length ? await db.select({ id: schema.budgetHeads.id, name: schema.budgetHeads.name }).from(schema.budgetHeads).where(inArray(schema.budgetHeads.id, headIds)).all() : [];
  const byUser = new Map(payments.map((p) => [p.userId, p]));
  const rows: PayrollRow[] = [];
  for (const person of people.values()) {
    const payment = byUser.get(person.id);
    if (!onPayroll(person, month, !!payment)) continue;
    const doc = payment?.payslipDocumentId ? docs.find((d) => d.id === payment.payslipDocumentId) : undefined;
    const txn = payment?.transactionId ? txns.find((t) => t.id === payment.transactionId && t.voidedAt === null) : undefined;
    const fund = payment?.fundId ? funds.all.find((f) => f.id === payment.fundId) : undefined;
    rows.push({
      person: { id: person.id, name: person.name, role: person.role, ...(person.avatarUrl ? { avatarUrl: person.avatarUrl } : {}) },
      email: person.email,
      title: person.title ?? null,
      entityId: payslipEntity(person),
      monthlyPoisha: salaries.get(person.id) ?? null,
      status: payment ? "paid" : "not_paid",
      payment: payment
        ? {
            id: payment.id,
            paidOn: payment.paidOn,
            method: payment.method ?? null,
            note: payment.paymentNote,
            grossPoisha: payment.grossPoisha,
            netPoisha: payment.amountPoisha,
            fund: fund ? { id: fund.id, name: fund.name, code: fund.code } : null,
            budgetHeadName: heads.find((h) => h.id === txn?.headId)?.name ?? null,
            expenseNo: txn?.expenseNo ?? null,
            transactionId: txn?.id ?? null,
          }
        : null,
      payslip: doc ? { documentId: doc.id, reference: doc.ref } : null,
      suggestedFundId: suggestedFundFor(person.id, funds.options),
    });
  }
  rows.sort((a, b) => a.person.name.localeCompare(b.person.name));
  const totals = payrollTotals(rows.map((r) => ({ monthlyPoisha: r.monthlyPoisha, paidPoisha: r.payment?.netPoisha ?? null })));
  return { month, locked: lockReason !== null, lockReason, rows, totals, funds: funds.options };
}
