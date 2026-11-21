import { describe, expect, it } from "vitest";
import type { PayrollFundOption, PayrollRow } from "@big-brain/types";
import { bulkSummary, chunk, defaultFundId, fundOptionLabel, mergeResults, paidText, payableRows, payrollMonth, payslipReadyRows, shiftMonth } from "./payroll-view";

const fund: PayrollFundOption = { fundId: "fund_ht", fundName: "HealthTech", fundCode: "HT", entityId: "lab", budgetHeadId: "h", budgetHeadName: "RA salary", raIds: ["usr_nadia"] };

function row(over: Partial<PayrollRow>): PayrollRow {
  return {
    person: { id: "usr_x", name: "X", role: { id: "r", name: "Role", color: "#000000", defaultLevel: "member" } },
    email: "x@big-matrix.com",
    title: null,
    entityId: "lab",
    monthlyPoisha: 50_000_00,
    status: "not_paid",
    payment: null,
    payslip: null,
    suggestedFundId: null,
    ...over,
  };
}

const paid = { id: "p", paidOn: "2026-11-18", method: "bank_transfer" as const, note: null, grossPoisha: 1, netPoisha: 1, fund: null, budgetHeadName: null, expenseNo: null, transactionId: null };

describe("payroll view", () => {
  it("reads the month from the query and falls back on a bad one", () => {
    expect(payrollMonth("2026-10", "2026-11")).toBe("2026-10");
    expect(payrollMonth("2026-13", "2026-11")).toBe("2026-11");
    expect(payrollMonth(null, "2026-11")).toBe("2026-11");
    expect(shiftMonth("2026-01", -1)).toBe("2025-12");
    expect(shiftMonth("2026-12", 1)).toBe("2027-01");
  });

  it("describes a payment and a fund", () => {
    expect(paidText({ paidOn: "2026-11-18", method: "bank_transfer" })).toBe("Paid Wed 18 Nov 2026 by bank transfer");
    expect(paidText({ paidOn: "2026-11-18", method: null })).toBe("Paid Wed 18 Nov 2026");
    expect(fundOptionLabel(fund)).toBe("HealthTech (HT), RA salary");
  });

  it("picks rows for bulk actions", () => {
    const rows = [row({ person: { ...row({}).person, id: "a" } }), row({ monthlyPoisha: null }), row({ status: "paid", payment: paid }), row({ status: "paid", payment: paid, payslip: { documentId: "d", reference: "R" } })];
    expect(payableRows(rows)).toHaveLength(1);
    expect(payslipReadyRows(rows)).toHaveLength(1);
  });

  it("chunks selections and merges the results", () => {
    expect(chunk([1, 2, 3, 4, 5, 6, 7], 3)).toEqual([[1, 2, 3], [4, 5, 6], [7]]);
    expect(chunk([], 3)).toEqual([]);
    const merged = mergeResults([{ done: ["a"], skipped: [] }, { done: ["b"], skipped: [{ userId: "c", reason: "C has no salary set." }] }]);
    expect(merged).toEqual({ done: ["a", "b"], skipped: [{ userId: "c", reason: "C has no salary set." }] });
    expect(bulkSummary(merged, "paid")).toEqual({ title: "Marked 2 people paid", description: "1 skipped: C has no salary set." });
    expect(bulkSummary({ done: ["a"], skipped: [] }, "payslips")).toEqual({ title: "Generated 1 payslip", description: undefined });
  });

  it("suggests the RA's grant only when it can take salaries", () => {
    expect(defaultFundId({ suggestedFundId: "fund_ht" }, [fund])).toBe("fund_ht");
    expect(defaultFundId({ suggestedFundId: "fund_gone" }, [fund])).toBe("");
    expect(defaultFundId({ suggestedFundId: null }, [fund])).toBe("");
  });
});
