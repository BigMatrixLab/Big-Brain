import type { ExpenseAccount, ExpenseAccountQuery, ExpenseRequest, ExpenseRequestFormOptions, ExpenseRequestInput, ExpenseRequestQuery, FinanceEntityFilter, FinanceFile, FinanceMonth, FinanceOverview, FinanceTransaction, Fund, FundExport, FundSheet, MarkPaidInput, MonthKey, Payslip, SalaryMonth, TransactionInput } from "@big-brain/types";
import type { Http } from "../http";
import { qs } from "../http";
import { uploadFile } from "../files";
import { httpFundWriteApi, type FundWriteApi } from "./finance-funds";

export { monthOfDay, shiftMonth, monthName, isDayLocked, sumPoisha, headTotals, fundTotals, closedThroughOf, nextRequestStatus, fundCsv } from "./finance-rules";
export type { RequestAction } from "./finance-rules";
export { stamp } from "./finance-mock-seeds";
export type { FundRowMock, RequestRow, MonthRow, HeadRow, FinanceStore } from "./finance-mock-seeds";
export { createStore, resetMockFinance } from "./finance-mock-store";
export { expenseNumber, SALARY, RAISE_FROM, salaryLines, salaryMonthsFor } from "./finance-mock-helpers";
export { mockFinanceApi, mockFundsOfProject, mockRequestsOfProject, mockPendingExpenseRequests } from "./finance-mock";

/**
 * Finance. Superadmins have full access; everyone else (Member and Admin)
 * sees only their own expense requests and salary (feature plan, Finance).
 *
 * Audit: the server writes an `audit_log` row for every finance change
 * (transactions, months, request decisions, payments) and for every view of
 * finance records: overview, fund sheets, exports, other people's requests
 * and payslips. Viewing your own requests or salary is not audited.
 * Closed months: any change dated in a closed month is refused with 409 `conflict`.
 */
export interface FinanceApi extends FundWriteApi {
  /** Superadmin. All funds combined for the entity filter, last six months and their status. Audited view. */
  overview(query?: { entity?: FinanceEntityFilter }): Promise<FinanceOverview>;
  /** Superadmin. Funds with their budget heads and totals. Audited view. */
  funds(query?: { entity?: FinanceEntityFilter }): Promise<Fund[]>;
  /** Superadmin. One fund's sheet: totals, heads and every transaction, voided ones included. Audited view. */
  fund(id: string): Promise<FundSheet>;
  /** Superadmin. Adds income or an expense. Refused in a closed month. */
  addTransaction(fundId: string, input: TransactionInput): Promise<FinanceTransaction>;
  /** Superadmin. Changes a transaction; history keeps the old values. Refused when the old or new date is in a closed month. */
  updateTransaction(id: string, input: TransactionInput): Promise<FinanceTransaction>;
  /** Superadmin. Voids a transaction (never deleted): it stays on the sheet and counts for nothing. Refused in a closed month. */
  voidTransaction(id: string, reason: string): Promise<FinanceTransaction>;
  /** Superadmin. The last six months, oldest first. */
  months(): Promise<FinanceMonth[]>;
  /** Superadmin. Closes an ended month. Earlier months must be closed first. */
  closeMonth(month: MonthKey): Promise<FinanceMonth>;
  /** Superadmin. Reopens a closed month; the reason is kept and audited. */
  reopenMonth(month: MonthKey, reason: string): Promise<FinanceMonth>;
  /** Superadmin. The fund sheet as CSV for funders; the page downloads it. Audited. */
  exportFund(id: string): Promise<FundExport>;

  /** The signed-in person's expense requests, newest first. */
  myRequests(): Promise<ExpenseRequest[]>;
  /** Superadmin. Every request, pending first, then newest. Audited view. */
  allRequests(query?: ExpenseRequestQuery): Promise<ExpenseRequest[]>;
  /** Own request, or any request for a Superadmin. Others get not_found. */
  getRequest(id: string): Promise<ExpenseRequest>;
  /** Projects and budget heads the request form may offer the signed-in person. */
  requestFormOptions(): Promise<ExpenseRequestFormOptions>;
  submitRequest(input: ExpenseRequestInput): Promise<ExpenseRequest>;
  /** Superadmin, not the requester. Pending only. */
  approveRequest(id: string): Promise<ExpenseRequest>;
  /** Superadmin. Pending only; the reason is shown to the requester. */
  rejectRequest(id: string, reason: string): Promise<ExpenseRequest>;
  /**
   * Superadmin. Records the expense in the fund and head, dated today. An approved request is paid;
   * a pending one is approved and paid in one step ("Pay now"), never by the requester.
   */
  markPaid(id: string, input: MarkPaidInput): Promise<ExpenseRequest>;
  /** The requester withdraws a pending request. Soft delete; `restoreRequest` undoes it. */
  withdrawRequest(id: string): Promise<void>;
  restoreRequest(id: string): Promise<ExpenseRequest>;

  /** The signed-in person's expense account per project: total, paid and due. Separate from salary. */
  myAccount(): Promise<ExpenseAccount>;
  /** Superadmin. Every member's expense account per project, sorted by project. Audited view. */
  allAccounts(query?: ExpenseAccountQuery): Promise<ExpenseAccount>;

  /** The signed-in person's salary months, newest first. Private: never logged. */
  mySalary(): Promise<SalaryMonth[]>;
  /** One of the signed-in person's payslips. */
  payslip(id: string): Promise<Payslip>;
}

// ---------- HTTP ----------

const enc = encodeURIComponent;

/** Uploads the receipt's bytes first (signed URL), then returns the input with the stored fileId and no Blob. */
async function withUpload<T extends { receipt?: FinanceFile | null }>(http: Http, input: T, ownerModule: "expense" | "fund"): Promise<T> {
  const receipt = input.receipt;
  if (!receipt?.file) return input;
  const { file, ...meta } = receipt;
  const fileId = await uploadFile(http, file, { name: receipt.name, ownerModule });
  return { ...input, receipt: { ...meta, fileId } };
}

export function httpFinanceApi(http: Http): FinanceApi {
  return {
    ...httpFundWriteApi(http),
    overview: (query = {}) => http.get(`/v1/finance/overview${qs({ entity: query.entity })}`),
    funds: (query = {}) => http.get(`/v1/funds${qs({ entity: query.entity })}`),
    fund: (id) => http.get(`/v1/funds/${enc(id)}`),
    addTransaction: async (fundId, input) => http.post(`/v1/funds/${enc(fundId)}/transactions`, await withUpload(http, input, "fund")),
    updateTransaction: async (id, input) => http.patch(`/v1/transactions/${enc(id)}`, await withUpload(http, input, "fund")),
    voidTransaction: (id, reason) => http.post(`/v1/transactions/${enc(id)}/void`, { reason }),
    months: () => http.get("/v1/finance/months"),
    closeMonth: (month) => http.post(`/v1/finance/months/${enc(month)}/close`),
    reopenMonth: (month, reason) => http.post(`/v1/finance/months/${enc(month)}/reopen`, { reason }),
    exportFund: (id) => http.get(`/v1/funds/${enc(id)}/export${qs({ format: "csv" })}`),
    myRequests: () => http.get("/v1/me/expense-requests"),
    allRequests: (query = {}) => http.get(`/v1/expense-requests${qs({ status: query.status, entity: query.entity, project: query.projectId })}`),
    getRequest: (id) => http.get(`/v1/expense-requests/${enc(id)}`),
    requestFormOptions: () => http.get("/v1/me/expense-requests/options"),
    submitRequest: async (input) => http.post("/v1/me/expense-requests", await withUpload(http, input, "expense")),
    approveRequest: (id) => http.post(`/v1/expense-requests/${enc(id)}/approve`),
    rejectRequest: (id, reason) => http.post(`/v1/expense-requests/${enc(id)}/reject`, { reason }),
    markPaid: (id, input) => http.post(`/v1/expense-requests/${enc(id)}/mark-paid`, input),
    withdrawRequest: (id) => http.delete(`/v1/me/expense-requests/${enc(id)}`),
    restoreRequest: (id) => http.post(`/v1/me/expense-requests/${enc(id)}/restore`),
    myAccount: () => http.get("/v1/me/expense-account"),
    allAccounts: (query = {}) => http.get(`/v1/expense-accounts${qs({ entity: query.entity, project: query.projectId })}`),
    mySalary: () => http.get("/v1/me/salary"),
    payslip: (id) => http.get(`/v1/me/salary/${enc(id)}`),
  };
}
