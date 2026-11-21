import type {
  FinanceTransaction,
  MonthKey,
  Payroll,
  PayrollBulkPayInput,
  PayrollBulkPayslipInput,
  PayrollBulkResult,
  PayrollFundOption,
  PayrollPayInput,
  PayrollRow,
  PersonSalary,
  SalaryPaymentMethod,
  SalaryRecord,
  SalarySetInput,
} from "@big-brain/types";
import { dhakaDayKey, PAYROLL_PAY_CHUNK, PAYROLL_PAYSLIP_CHUNK, payrollTotals, salaryCategoryOf } from "@big-brain/shared";
import type { Http } from "../http";
import { qs } from "../http";
import { people, personRef } from "../mock/fixtures";
import { conflict, invalid, mockList, mockRead, mockWrite, newId, notFound, nowIso, requireLevel, viewer } from "../mock/transport";
import { ApiError } from "../errors";
import { MOCK_TODAY, mockClosedMonths, mockFinanceStore, monthName, monthOfDay, RAISE_FROM, SALARY, salaryMonthsFor } from "./finance";
import { registerFields } from "./finance-funds";

/**
 * Payroll (finance v2 plan, section 4). Superadmin only, except reading your own salary.
 * Mark paid can file the salary as an approved expense in a fund under RA salary or Salary;
 * Generate payslip issues the payslip document (letterhead, reference number, QR code).
 * Closed months refuse every change with 409 `conflict`. Salary amounts are never logged.
 */
export interface PayrollApi {
  /** Superadmin. One month's payroll; defaults to the current Dhaka month. */
  payroll(month?: MonthKey): Promise<Payroll>;
  /** Superadmin. Marks one person paid for a month, optionally from a fund. Returns the month again. */
  pay(userId: string, input: PayrollPayInput): Promise<Payroll>;
  /** Superadmin. Marks up to PAYROLL_PAY_CHUNK people paid; people already paid or without a salary are skipped. */
  payMany(input: PayrollBulkPayInput): Promise<PayrollBulkResult>;
  /** Superadmin. Issues the payslip for a paid month. Returns the month again. */
  generatePayslip(userId: string, month: MonthKey): Promise<Payroll>;
  /** Superadmin. Issues up to PAYROLL_PAYSLIP_CHUNK payslips; unpaid or already issued are skipped. */
  generatePayslips(input: PayrollBulkPayslipInput): Promise<PayrollBulkResult>;
  /** Superadmin, or the person themselves. Current salary and history. Others' views are audited. */
  personSalary(userId: string): Promise<PersonSalary>;
  /** Superadmin. Sets the fixed monthly salary from the first of a month. */
  setSalary(userId: string, input: SalarySetInput): Promise<PersonSalary>;
}

export { PAYROLL_PAY_CHUNK, PAYROLL_PAYSLIP_CHUNK };

const ONLY = "Payroll is limited to Superadmins. You can see your own salary under My salary.";

// ---------- Mock ----------

interface MockPayment {
  id: string;
  userId: string;
  month: MonthKey;
  paidOn: string;
  method: SalaryPaymentMethod;
  note: string | null;
  grossPoisha: number;
  fundId: string | null;
  transactionId: string | null;
  payslip: { documentId: string; reference: string } | null;
}

interface MockSalary extends SalaryRecord {
  userId: string;
  removed: boolean;
}

interface PayrollStore {
  salaries: MockSalary[];
  payments: MockPayment[];
  nextSerial: number;
}

function createPayrollStore(): PayrollStore {
  const salaries: MockSalary[] = [];
  const payments: MockPayment[] = [];
  for (const [userId, plan] of Object.entries(SALARY)) {
    const months = salaryMonthsFor(userId);
    const oldest = months[months.length - 1]?.month;
    if (!oldest) continue;
    const base = { setBy: null, setAt: null, userId, removed: false };
    if (oldest < RAISE_FROM) salaries.push({ ...base, id: `slr_${userId.slice(4)}_1`, monthlyPoisha: plan.before * 100, effectiveFrom: oldest });
    salaries.push({ ...base, id: `slr_${userId.slice(4)}_2`, monthlyPoisha: plan.from * 100, effectiveFrom: oldest < RAISE_FROM ? RAISE_FROM : oldest });
    for (const m of months) {
      if (m.status !== "paid" || !m.paidOn) continue;
      payments.push({ id: m.id, userId, month: m.month, paidOn: m.paidOn, method: "bank_transfer", note: null, grossPoisha: m.grossPoisha, fundId: null, transactionId: null, payslip: null });
    }
  }
  return { salaries, payments, nextSerial: 500 };
}

let store: PayrollStore | null = null;
const db = (): PayrollStore => (store ??= createPayrollStore());

/** Puts the payroll mock back to its fixtures, for tests. */
export function resetMockPayroll(): void {
  store = null;
}

function salaryFor(userId: string, month: MonthKey): number | null {
  const rows = db().salaries.filter((s) => s.userId === userId && !s.removed && s.effectiveFrom <= month);
  rows.sort((a, b) => b.effectiveFrom.localeCompare(a.effectiveFrom));
  return rows[0]?.monthlyPoisha ?? null;
}

function fundOptions(): PayrollFundOption[] {
  const fin = mockFinanceStore();
  const out: PayrollFundOption[] = [];
  for (const f of [...fin.funds].sort((a, b) => a.name.localeCompare(b.name))) {
    if (f.status === "closed") continue;
    const head = salaryCategoryOf(fin.heads.filter((h) => h.fundId === f.id && !h.removed));
    if (head) out.push({ fundId: f.id, fundName: f.name, fundCode: f.code, entityId: f.entityId, budgetHeadId: head.id, budgetHeadName: head.name, raIds: [...f.raIds] });
  }
  return out;
}

function lockOf(month: MonthKey): string | null {
  return mockClosedMonths().includes(month) ? `${monthName(month)} is closed, so its payroll is locked. A Superadmin can reopen it from Finance, Months, with a reason.` : null;
}

function refuseLocked(month: MonthKey, paidOn?: string): void {
  const lock = lockOf(month);
  if (lock) conflict(lock);
  if (paidOn && lockOf(monthOfDay(paidOn))) conflict(`${monthName(monthOfDay(paidOn))} is closed. A Superadmin must reopen it before its numbers can change.`);
}

function buildPayroll(month: MonthKey): Payroll {
  const options = fundOptions();
  const fin = mockFinanceStore();
  const rows: PayrollRow[] = [];
  for (const p of people) {
    const payment = db().payments.find((x) => x.userId === p.id && x.month === month);
    const joined = monthOfDay(dhakaDayKey(Date.parse(p.joinedAt)));
    if (!payment && (p.status !== "active" || joined > month)) continue;
    const fund = payment?.fundId ? fin.funds.find((f) => f.id === payment.fundId) : undefined;
    const txn = payment?.transactionId ? fin.transactions.find((t) => t.id === payment.transactionId && !t.voidedAt) : undefined;
    rows.push({
      person: personRef(p.id),
      email: p.email,
      title: p.title ?? null,
      entityId: [...p.entityIds].sort()[0] ?? "solutions",
      monthlyPoisha: salaryFor(p.id, month),
      status: payment ? "paid" : "not_paid",
      payment: payment
        ? {
            id: payment.id,
            paidOn: payment.paidOn,
            method: payment.method,
            note: payment.note,
            grossPoisha: payment.grossPoisha,
            netPoisha: payment.grossPoisha,
            fund: fund ? { id: fund.id, name: fund.name, code: fund.code } : null,
            budgetHeadName: txn?.budgetHeadName ?? null,
            expenseNo: txn?.expenseNo ?? null,
            transactionId: txn?.id ?? null,
          }
        : null,
      payslip: payment?.payslip ?? null,
      suggestedFundId: options.find((o) => o.raIds.includes(p.id))?.fundId ?? null,
    });
  }
  rows.sort((a, b) => a.person.name.localeCompare(b.person.name));
  const totals = payrollTotals(rows.map((r) => ({ monthlyPoisha: r.monthlyPoisha, paidPoisha: r.payment?.netPoisha ?? null })));
  const lockReason = lockOf(month);
  return { month, locked: lockReason !== null, lockReason, rows, totals, funds: options };
}

/** Records one payment (and its fund expense). Throws ApiError when it cannot. */
function payOne(userId: string, input: Omit<PayrollPayInput, "fundId">, fundId: string | null | undefined): void {
  const person = people.find((p) => p.id === userId) ?? notFound("That person");
  if (db().payments.some((p) => p.userId === userId && p.month === input.month)) conflict(`${person.name} is already paid for ${monthName(input.month)}.`);
  const gross = salaryFor(userId, input.month);
  if (gross === null) invalid(`${person.name} has no salary for ${monthName(input.month)}. Set it on their profile first.`, { userId: "no_salary" });
  let transactionId: string | null = null;
  if (fundId) {
    const option = fundOptions().find((o) => o.fundId === fundId);
    if (!option) invalid("That fund cannot take salaries. Pick an open fund with an RA salary or Salary category, or leave it empty.", { fundId: "no_salary_category" });
    const fin = mockFinanceStore();
    const fund = fin.funds.find((f) => f.id === fundId)!;
    const description = `Salary, ${monthName(input.month)}`;
    const txn: FinanceTransaction = {
      ...registerFields(fin, fund, { direction: "expense", occurredOn: input.paidOn, description, amountPoisha: gross, payeeUserId: userId, status: "approved" }, false),
      id: newId("txn"),
      fundId,
      direction: "expense",
      occurredOn: input.paidOn,
      budgetHeadId: option.budgetHeadId,
      budgetHeadName: option.budgetHeadName,
      description,
      amountPoisha: gross,
      project: null,
      receipt: null,
      createdBy: personRef(viewer().id),
      createdAt: nowIso(),
      expenseRequestId: null,
      voidedAt: null,
      voidedBy: null,
      voidReason: null,
    };
    fin.transactions.push(txn);
    transactionId = txn.id;
  }
  db().payments.push({
    id: `sal_${userId.slice(4)}_${input.month.replace("-", "")}`,
    userId,
    month: input.month,
    paidOn: input.paidOn,
    method: input.method,
    note: input.note?.trim() || null,
    grossPoisha: gross,
    fundId: fundId ?? null,
    transactionId,
    payslip: null,
  });
}

function checkPayDate(paidOn: string): void {
  if (paidOn > MOCK_TODAY) invalid("The payment date cannot be in the future.", { paidOn: "future" });
}

function payslipOne(userId: string, month: MonthKey): void {
  const person = people.find((p) => p.id === userId) ?? notFound("That person");
  const payment = db().payments.find((p) => p.userId === userId && p.month === month);
  if (!payment) conflict(`Mark ${person.name} paid for ${monthName(month)} before you generate the payslip.`);
  if (payment.payslip) conflict(`${person.name} already has a payslip, ${payment.payslip.reference}, for ${monthName(month)}.`);
  const entity = [...person.entityIds].sort()[0] ?? "solutions";
  const serial = db().nextSerial++;
  payment.payslip = { documentId: newId("doc"), reference: `${entity === "lab" ? "BML" : "BMS"}/FIN/${month.slice(0, 4)}/${String(serial).padStart(4, "0")}` };
}

function bulk(ids: string[], run: (userId: string) => void): PayrollBulkResult {
  const result: PayrollBulkResult = { done: [], skipped: [] };
  for (const userId of [...new Set(ids)]) {
    try {
      run(userId);
      result.done.push(userId);
    } catch (error) {
      if (!(error instanceof ApiError)) throw error;
      result.skipped.push({ userId, reason: error.message });
    }
  }
  return result;
}

function salaryOf(userId: string): PersonSalary {
  const history = db()
    .salaries.filter((s) => s.userId === userId && !s.removed)
    .sort((a, b) => b.effectiveFrom.localeCompare(a.effectiveFrom))
    .map(({ userId: _u, removed: _r, ...rest }) => rest);
  return { current: history.find((h) => h.effectiveFrom <= monthOfDay(MOCK_TODAY)) ?? null, history };
}

export function mockPayrollApi(): PayrollApi {
  return {
    payroll: (month) =>
      mockList(
        () => {
          requireLevel("superadmin", ONLY);
          return buildPayroll(month ?? monthOfDay(MOCK_TODAY));
        },
        () => {
          requireLevel("superadmin", ONLY);
          return { ...buildPayroll(month ?? monthOfDay(MOCK_TODAY)), rows: [], totals: payrollTotals([]) };
        },
      ),
    pay: (userId, input) =>
      mockWrite(() => {
        requireLevel("superadmin", ONLY);
        refuseLocked(input.month, input.paidOn);
        checkPayDate(input.paidOn);
        payOne(userId, input, input.fundId);
        return buildPayroll(input.month);
      }),
    payMany: (input) =>
      mockWrite(() => {
        requireLevel("superadmin", ONLY);
        if (input.items.length === 0 || input.items.length > PAYROLL_PAY_CHUNK) invalid(`Pay between 1 and ${PAYROLL_PAY_CHUNK} people at a time.`);
        refuseLocked(input.month, input.paidOn);
        checkPayDate(input.paidOn);
        return bulk(
          input.items.map((i) => i.userId),
          (userId) => payOne(userId, input, input.items.find((i) => i.userId === userId)?.fundId),
        );
      }),
    generatePayslip: (userId, month) =>
      mockWrite(() => {
        requireLevel("superadmin", ONLY);
        refuseLocked(month);
        payslipOne(userId, month);
        return buildPayroll(month);
      }),
    generatePayslips: (input) =>
      mockWrite(() => {
        requireLevel("superadmin", ONLY);
        if (input.userIds.length === 0 || input.userIds.length > PAYROLL_PAYSLIP_CHUNK) invalid(`Generate between 1 and ${PAYROLL_PAYSLIP_CHUNK} payslips at a time.`);
        refuseLocked(input.month);
        return bulk(input.userIds, (userId) => payslipOne(userId, input.month));
      }),
    personSalary: (userId) =>
      mockRead(() => {
        if (userId !== viewer().id) requireLevel("superadmin", "Salaries are private. You can see only your own.");
        if (!people.some((p) => p.id === userId)) notFound("That person");
        return salaryOf(userId);
      }),
    setSalary: (userId, input) =>
      mockWrite(() => {
        requireLevel("superadmin", "Only Superadmins can set salaries.");
        if (!people.some((p) => p.id === userId)) notFound("That person");
        if (!Number.isSafeInteger(input.monthlyPoisha) || input.monthlyPoisha <= 0) invalid("Enter an amount above zero.", { monthlyPoisha: "positive" });
        if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(input.effectiveFrom)) invalid("Use a month like 2026-11.", { effectiveFrom: "month" });
        if (lockOf(input.effectiveFrom)) conflict(`${monthName(input.effectiveFrom)} is closed, so a salary cannot start in it. Pick a later month, or reopen it from Finance, Months.`);
        for (const s of db().salaries) if (s.userId === userId && s.effectiveFrom === input.effectiveFrom) s.removed = true;
        db().salaries.push({ id: newId("slr"), userId, monthlyPoisha: input.monthlyPoisha, effectiveFrom: input.effectiveFrom, setBy: personRef(viewer().id), setAt: nowIso(), removed: false });
        return salaryOf(userId);
      }),
  };
}

// ---------- HTTP ----------

const enc = encodeURIComponent;

export function httpPayrollApi(http: Http): PayrollApi {
  return {
    payroll: (month) => http.get(`/v1/finance/payroll${qs({ month })}`),
    pay: (userId, input) => http.post(`/v1/finance/payroll/${enc(userId)}/pay`, input),
    payMany: (input) => http.post("/v1/finance/payroll/pay", input),
    generatePayslip: (userId, month) => http.post(`/v1/finance/payroll/${enc(userId)}/payslip`, { month }),
    generatePayslips: (input) => http.post("/v1/finance/payroll/payslips", input),
    personSalary: (userId) => http.get(`/v1/people/${enc(userId)}/salary`),
    setSalary: (userId, input) => http.put(`/v1/people/${enc(userId)}/salary`, input),
  };
}
