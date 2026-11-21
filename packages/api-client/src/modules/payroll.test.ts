import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { ApiErrorCode } from "@big-brain/types";
import { payrollTotals, payslipFields, salaryCategoryOf } from "@big-brain/shared";
import { createApiClient } from "../client";
import { ApiError } from "../errors";
import { resetMockSettings, setMockSettings } from "../mock/scenario";
import { resetMockFinance, salaryLines } from "./finance";
import { resetMockPayroll } from "./payroll";

const api = createApiClient({ mode: "mock" });
const NOV = "2026-11";
const HT = "fund_lab_healthtech";
const pay = { month: NOV, paidOn: "2026-11-18", method: "bank_transfer" as const };

function as(viewerId: string) {
  setMockSettings({ viewerId });
}

async function errorCode(promise: Promise<unknown>): Promise<ApiErrorCode | "none"> {
  try {
    await promise;
    return "none";
  } catch (error) {
    if (error instanceof ApiError) return error.code;
    throw error;
  }
}

beforeEach(() => {
  resetMockSettings();
  resetMockFinance();
  resetMockPayroll();
  as("usr_tanvir");
});

afterEach(() => resetMockSettings());

describe("payroll rules", () => {
  it("totals paid at what was paid and unpaid at the salary, skipping people without one", () => {
    expect(payrollTotals([{ monthlyPoisha: 100_00, paidPoisha: null }, { monthlyPoisha: 50_00, paidPoisha: 50_00 }, { monthlyPoisha: null, paidPoisha: null }])).toEqual({
      people: 2,
      paidCount: 1,
      payrollPoisha: 150_00,
      paidPoisha: 50_00,
      unpaidPoisha: 100_00,
    });
  });

  it("files salaries under RA salary first, then Salary", () => {
    expect(salaryCategoryOf([{ name: "Equipment" }, { name: "Salary" }, { name: "RA salary" }])?.name).toBe("RA salary");
    expect(salaryCategoryOf([{ name: "salary" }])?.name).toBe("salary");
    expect(salaryCategoryOf([{ name: "Travel" }])).toBeUndefined();
  });

  it("maps payment lines to payslip fields that add up to the gross", () => {
    const gross = 1_10_000_00 + 37;
    const f = payslipFields({ month: NOV, position: "Researcher", grossPoisha: gross, deductionsPoisha: 0, lines: salaryLines(gross) });
    expect(f.basic + f.houseRent + f.medical).toBe(gross);
    expect(f).toMatchObject({ payMonth: NOV, position: "Researcher", deductions: 0 });
  });
});

describe("payroll mock", () => {
  it("is Superadmin only, except your own salary", async () => {
    as("usr_misbah");
    expect(await errorCode(api.payroll.payroll(NOV))).toBe("forbidden");
    expect(await errorCode(api.payroll.pay("usr_misbah", pay))).toBe("forbidden");
    expect(await errorCode(api.payroll.personSalary("usr_nadia"))).toBe("forbidden");
    expect((await api.payroll.personSalary("usr_misbah")).current).not.toBeNull();
    as("usr_farhan");
    expect(await errorCode(api.payroll.payroll(NOV))).toBe("forbidden");
    expect(await errorCode(api.payroll.setSalary("usr_misbah", { monthlyPoisha: 1_00, effectiveFrom: "2026-12" }))).toBe("forbidden");
  });

  it("suggests the RA's grant and records an RA salary expense with the next number", async () => {
    const before = await api.payroll.payroll(NOV);
    const nadia = before.rows.find((r) => r.person.id === "usr_nadia")!;
    expect(nadia.suggestedFundId).toBe(HT);
    expect(before.totals.paidCount).toBe(0);
    const after = await api.payroll.pay("usr_nadia", { ...pay, fundId: HT });
    const row = after.rows.find((r) => r.person.id === "usr_nadia")!;
    expect(row.payment).toMatchObject({ budgetHeadName: "RA salary", expenseNo: "EXP-HT-013", netPoisha: nadia.monthlyPoisha });
    expect(after.totals.paidPoisha).toBe(nadia.monthlyPoisha);
    const sheet = await api.finance.fund(HT);
    expect(sheet.transactions.find((t) => t.expenseNo === "EXP-HT-013")).toMatchObject({ status: "approved", payee: { id: "usr_nadia" } });
    expect(await errorCode(api.payroll.pay("usr_nadia", pay))).toBe("conflict");
  });

  it("generates payslips only for paid months, in bulk with skips", async () => {
    expect(await errorCode(api.payroll.generatePayslip("usr_ayesha", NOV))).toBe("conflict");
    const paid = await api.payroll.payMany({ ...pay, items: [{ userId: "usr_ayesha" }, { userId: "usr_misbah" }] });
    expect(paid.done).toEqual(["usr_ayesha", "usr_misbah"]);
    const slips = await api.payroll.generatePayslips({ month: NOV, userIds: ["usr_ayesha", "usr_misbah", "usr_rafi"] });
    expect(slips.done).toEqual(["usr_ayesha", "usr_misbah"]);
    expect(slips.skipped.map((s) => s.userId)).toEqual(["usr_rafi"]);
    const month = await api.payroll.payroll(NOV);
    expect(month.rows.find((r) => r.person.id === "usr_ayesha")?.payslip?.reference).toMatch(/^BML\/FIN\/2026\//);
    expect(await errorCode(api.payroll.generatePayslips({ month: NOV, userIds: ["a", "b", "c", "d"] }))).toBe("invalid_input");
  });

  it("locks closed months and keeps salary history", async () => {
    const sept = await api.payroll.payroll("2026-09");
    expect(sept.locked).toBe(true);
    expect(await errorCode(api.payroll.pay("usr_karim", { ...pay, month: "2026-09" }))).toBe("conflict");
    expect(await errorCode(api.payroll.setSalary("usr_karim", { monthlyPoisha: 1_00, effectiveFrom: "2026-09" }))).toBe("conflict");
    await api.payroll.setSalary("usr_karim", { monthlyPoisha: 80_000_00, effectiveFrom: "2026-12" });
    const s = await api.payroll.setSalary("usr_karim", { monthlyPoisha: 82_000_00, effectiveFrom: "2026-12" });
    expect(s.history[0]).toMatchObject({ monthlyPoisha: 82_000_00, effectiveFrom: "2026-12" });
    expect(s.history.filter((h) => h.effectiveFrom === "2026-12")).toHaveLength(1);
    expect((await api.payroll.payroll("2026-12")).rows.find((r) => r.person.id === "usr_karim")?.monthlyPoisha).toBe(82_000_00);
  });
});
