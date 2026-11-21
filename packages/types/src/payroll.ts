import type { EntityId, PersonRef } from "./core";
import type { DayKey, MonthKey } from "./finance";

// Types for Finance payroll (docs/01-product/finance-v2-plan.md, section 4). Superadmin only,
// except a person's own salary. Money is integer poisha.

export type SalaryPaymentMethod = "bank_transfer" | "cash" | "cheque" | "mobile_banking";

/** A fund payroll can charge, with the category the expense goes under (RA salary, else Salary). */
export interface PayrollFundOption {
  fundId: string;
  fundName: string;
  fundCode: string | null;
  entityId: EntityId;
  budgetHeadId: string;
  budgetHeadName: string;
  /** People assigned to the fund as RAs: payroll suggests it as "paid from" for them. */
  raIds: string[];
}

export interface PayrollPayment {
  id: string;
  paidOn: DayKey;
  method: SalaryPaymentMethod | null;
  note: string | null;
  grossPoisha: number;
  netPoisha: number;
  /** The fund the salary was charged to, with its expense number, when one was picked. */
  fund: { id: string; name: string; code: string | null } | null;
  budgetHeadName: string | null;
  expenseNo: string | null;
  transactionId: string | null;
}

export interface PayrollRow {
  person: PersonRef;
  /** Work email: with the name, how an RA on a grant is matched to a person. */
  email: string;
  title: string | null;
  /** The letterhead the payslip uses: the person's entity (Lab when they belong to both). */
  entityId: EntityId;
  /** Fixed monthly salary in force for the month; null when none is set. */
  monthlyPoisha: number | null;
  status: "paid" | "not_paid";
  payment: PayrollPayment | null;
  payslip: { documentId: string; reference: string | null } | null;
  /** A fund the person is an assigned RA on, suggested as "paid from". */
  suggestedFundId: string | null;
}

export interface PayrollTotals {
  people: number;
  paidCount: number;
  payrollPoisha: number;
  paidPoisha: number;
  unpaidPoisha: number;
}

export interface Payroll {
  month: MonthKey;
  /** True when the month is closed: nothing can be paid or issued until it is reopened. */
  locked: boolean;
  lockReason: string | null;
  rows: PayrollRow[];
  totals: PayrollTotals;
  funds: PayrollFundOption[];
}

export interface PayrollPayInput {
  month: MonthKey;
  paidOn: DayKey;
  method: SalaryPaymentMethod;
  note?: string | null;
  /** Charge the salary to this fund as an approved expense. */
  fundId?: string | null;
}

export interface PayrollBulkPayInput {
  month: MonthKey;
  paidOn: DayKey;
  method: SalaryPaymentMethod;
  note?: string | null;
  /** At most PAYROLL_PAY_CHUNK people per call; the web sends larger selections in chunks. */
  items: { userId: string; fundId?: string | null }[];
}

export interface PayrollBulkPayslipInput {
  month: MonthKey;
  /** At most PAYROLL_PAYSLIP_CHUNK people per call. */
  userIds: string[];
}

export interface PayrollBulkResult {
  done: string[];
  skipped: { userId: string; reason: string }[];
}

export interface SalaryRecord {
  id: string;
  monthlyPoisha: number;
  /** First month the amount applies, "2026-12". */
  effectiveFrom: MonthKey;
  setBy: PersonRef | null;
  /** ISO time it was set; null on rows from before payroll. */
  setAt: string | null;
}

/** A person's salary as their profile shows it to a Superadmin (or to themselves). */
export interface PersonSalary {
  current: SalaryRecord | null;
  /** Newest first, the current one included; replaced rows are left out. */
  history: SalaryRecord[];
}

export interface SalarySetInput {
  monthlyPoisha: number;
  /** "2026-12": the amount applies from the first of that month. */
  effectiveFrom: MonthKey;
}
