import { describe, expect, it } from "vitest";
import type { ExpenseRequest, FinanceTransaction, SalaryMonth } from "@big-brain/types";
import {
  approvable,
  filterTransactions,
  headState,
  isLocked,
  monthLabel,
  monthOnly,
  percentChange,
  remainingText,
  requestPermissions,
  requestTarget,
  requestTargetLabel,
  salaryTotals,
  salaryYears,
  sheetTotals,
  signedAmount,
  sortForApprovals,
  validateRequest,
  validateTransaction,
  type RequestDraft,
  type TransactionDraft,
} from "./finance-view";

const person = { id: "usr_a", name: "A", role: { id: "r", name: "Researcher", color: "#000000", defaultLevel: "member" as const } };

function txn(partial: Partial<FinanceTransaction>): FinanceTransaction {
  return {
    id: "t",
    fundId: "f",
    direction: "expense",
    occurredOn: "2026-10-05",
    budgetHeadId: "h1",
    budgetHeadName: "Travel",
    description: "x",
    counterparty: null,
    amountPoisha: 100,
    project: null,
    receipt: null,
    createdBy: person,
    createdAt: "2026-10-05T05:00:00Z",
    expenseRequestId: null,
    expenseNo: null,
    receiptRef: null,
    voidedAt: null,
    voidedBy: null,
    voidReason: null,
    ...partial,
  };
}

const rows = [
  txn({ id: "1", direction: "income", budgetHeadId: null, amountPoisha: 6_00_000_00, occurredOn: "2026-09-02" }),
  txn({ id: "2", amountPoisha: 1_850_50, occurredOn: "2026-10-03" }),
  txn({ id: "3", amountPoisha: 99_999_99, occurredOn: "2026-10-09", budgetHeadId: "h2" }),
  txn({ id: "4", amountPoisha: 50_000_00, occurredOn: "2026-10-11", voidedAt: "2026-10-12T00:00:00Z" }),
];

describe("sheet totals", () => {
  it("adds integer poisha, leaves voided rows out and counts them separately", () => {
    expect(sheetTotals(rows)).toEqual({ incomePoisha: 6_00_000_00, expensePoisha: 1_01_850_49, netPoisha: 6_00_000_00 - 1_01_850_49, counted: 3, voided: 1 });
    expect(sheetTotals([])).toEqual({ incomePoisha: 0, expensePoisha: 0, netPoisha: 0, counted: 0, voided: 0 });
  });

  it("filters by month, head and type before totalling", () => {
    const october = filterTransactions(rows, { month: "2026-10", headId: "all", direction: "all" });
    expect(october.map((t) => t.id)).toEqual(["2", "3", "4"]);
    expect(sheetTotals(filterTransactions(rows, { month: "all", headId: "h1", direction: "expense" })).expensePoisha).toBe(1_850_50);
    expect(filterTransactions(rows, { month: "all", headId: "all", direction: "income" }).map((t) => t.id)).toEqual(["1"]);
  });

  it("signs amounts by direction", () => {
    expect(signedAmount(rows[0]!)).toBe("+৳6,00,000.00");
    expect(signedAmount(rows[1]!)).toBe("-৳1,850.50");
  });
});

describe("budget heads", () => {
  it("is ok, near the limit from 90%, and over past the allocation", () => {
    expect(headState({ allocatedPoisha: 1_000_00, spentPoisha: 899_99 })).toBe("ok");
    expect(headState({ allocatedPoisha: 1_000_00, spentPoisha: 900_00 })).toBe("near");
    expect(headState({ allocatedPoisha: 1_000_00, spentPoisha: 1_000_00 })).toBe("near");
    expect(headState({ allocatedPoisha: 1_000_00, spentPoisha: 1_000_01 })).toBe("over");
  });

  it("says what is left or how far over", () => {
    expect(remainingText({ remainingPoisha: 1_20_000_00 })).toBe("৳1,20,000.00 left");
    expect(remainingText({ remainingPoisha: -5_000_25 })).toBe("Over by ৳5,000.25");
  });
});

describe("months", () => {
  it("names months and finds closed days", () => {
    expect(monthLabel("2026-10")).toBe("October 2026");
    expect(monthOnly("2026-10")).toBe("October");
    expect(isLocked("2026-09-30", ["2026-09"])).toBe(true);
    expect(isLocked("2026-10-01", ["2026-09"])).toBe(false);
  });

  it("works out change only when there is a baseline", () => {
    expect(percentChange(110, 100)).toBe(10);
    expect(percentChange(50, 100)).toBe(-50);
    expect(percentChange(10, 0)).toBeNull();
  });
});

describe("transaction form", () => {
  const draft: TransactionDraft = { direction: "expense", occurredOn: "2026-11-10", budgetHeadId: "h1", description: "Bus fares", counterparty: "", amountPoisha: 1_250_00, projectId: "", receiptRef: "" };

  it("passes a complete expense", () => {
    expect(validateTransaction(draft, ["2026-09"], "2026-11-18")).toEqual({});
  });

  it("refuses a closed month, a future day, a missing head and a zero amount", () => {
    const errors = validateTransaction({ ...draft, occurredOn: "2026-09-15", budgetHeadId: "", amountPoisha: 0 }, ["2026-09"], "2026-11-18");
    expect(errors.occurredOn).toMatch(/September 2026 is closed/);
    expect(errors.budgetHeadId).toBeDefined();
    expect(errors.amountPoisha).toBeDefined();
    expect(validateTransaction({ ...draft, occurredOn: "2026-11-19" }, [], "2026-11-18").occurredOn).toMatch(/today or an earlier day/);
  });

  it("does not need a head for income", () => {
    expect(validateTransaction({ ...draft, direction: "income", budgetHeadId: "" }, [], "2026-11-18")).toEqual({});
  });
});

describe("request form", () => {
  const draft: RequestDraft = {
    purpose: "Bus fares",
    amountPoisha: 2_640_00,
    expenseDate: "2026-11-12",
    category: "transportation",
    chargeTo: "project",
    projectId: "prj_monsoon",
    projectOther: "",
    receiptName: "ticket.jpg",
  };

  it("needs a purpose, amount, past date, category, project and receipt", () => {
    expect(validateRequest(draft, "2026-11-18")).toEqual({});
    const errors = validateRequest({ purpose: "", amountPoisha: null, expenseDate: "", category: "", chargeTo: "project", projectId: "", projectOther: "", receiptName: null }, "2026-11-18");
    expect(Object.keys(errors).sort()).toEqual(["amountPoisha", "category", "expenseDate", "projectId", "purpose", "receipt"]);
    expect(validateRequest({ ...draft, expenseDate: "2026-11-19" }, "2026-11-18").expenseDate).toBeDefined();
    expect(validateRequest({ ...draft, amountPoisha: 5_00_000_01 }, "2026-11-18").amountPoisha).toMatch(/5,00,000/);
  });

  it("needs a note when the money is not for a project", () => {
    const other = { ...draft, chargeTo: "other" as const, projectId: "" };
    expect(validateRequest({ ...other, projectOther: " " }, "2026-11-18").projectOther).toMatch(/what it is for/);
    expect(validateRequest({ ...other, projectOther: "Office internet bill" }, "2026-11-18")).toEqual({});
  });

  it("sends a project or the Other note, never both", () => {
    expect(requestTarget({ ...draft, projectOther: "left over" })).toEqual({ projectId: "prj_monsoon", projectOther: null });
    expect(requestTarget({ ...draft, chargeTo: "other", projectOther: "  Office move " })).toEqual({ projectId: null, projectOther: "Office move" });
    expect(requestTargetLabel({ project: null, projectOther: "Office move" })).toBe("Other: Office move");
    expect(requestTargetLabel({ project: { id: "p", name: "Scriptor" }, projectOther: null })).toBe("Scriptor");
  });
});

describe("request permissions and transitions", () => {
  const superadmin = { id: "usr_s", level: "superadmin" as const };
  const admin = { id: "usr_ad", level: "admin" as const };
  const member = { id: "usr_a", level: "member" as const };
  const request = (status: ExpenseRequest["status"], requesterId = "usr_a") => ({ status, requester: { ...person, id: requesterId }, submittedAt: "2026-11-01T00:00:00Z" });

  it("lets a Superadmin decide pending requests and pay approved ones", () => {
    expect(requestPermissions(request("pending"), superadmin)).toEqual({ canApprove: true, canReject: true, canMarkPaid: false, canPayNow: true, canWithdraw: false });
    expect(requestPermissions(request("approved"), superadmin)).toEqual({ canApprove: false, canReject: false, canMarkPaid: true, canPayNow: false, canWithdraw: false });
    expect(requestPermissions(request("paid"), superadmin)).toEqual({ canApprove: false, canReject: false, canMarkPaid: false, canPayNow: false, canWithdraw: false });
    expect(requestPermissions(request("rejected"), superadmin).canApprove).toBe(false);
  });

  it("never lets Admins or Members decide, and lets requesters withdraw only pending", () => {
    expect(requestPermissions(request("pending", "usr_ad"), admin)).toEqual({ canApprove: false, canReject: false, canMarkPaid: false, canPayNow: false, canWithdraw: true });
    expect(requestPermissions(request("approved"), member).canWithdraw).toBe(false);
    expect(requestPermissions(request("pending"), member).canApprove).toBe(false);
  });

  it("does not let a Superadmin approve their own request", () => {
    expect(requestPermissions(request("pending", "usr_s"), superadmin).canApprove).toBe(false);
    expect(requestPermissions(request("pending", "usr_s"), superadmin).canPayNow).toBe(false);
  });

  it("sorts pending first and picks approvable rows for bulk approve", () => {
    const list = [
      { ...request("paid"), submittedAt: "2026-11-10T00:00:00Z", id: "p" },
      { ...request("pending"), submittedAt: "2026-11-01T00:00:00Z", id: "old" },
      { ...request("approved"), submittedAt: "2026-11-12T00:00:00Z", id: "a" },
      { ...request("pending"), submittedAt: "2026-11-05T00:00:00Z", id: "new" },
    ];
    expect(sortForApprovals(list).map((r) => r.id)).toEqual(["new", "old", "a", "p"]);
    const { ok, skipped } = approvable(list, superadmin);
    expect(ok.map((r) => r.id).sort()).toEqual(["new", "old"]);
    expect(skipped).toHaveLength(2);
  });
});

describe("salary", () => {
  const months: SalaryMonth[] = [
    { id: "3", month: "2026-11", grossPoisha: 85_000_00, deductionsPoisha: 0, netPoisha: 85_000_00, status: "pending", paidOn: null },
    { id: "2", month: "2026-10", grossPoisha: 85_000_00, deductionsPoisha: 0, netPoisha: 85_000_00, status: "paid", paidOn: "2026-11-02" },
    { id: "1", month: "2025-12", grossPoisha: 78_000_00, deductionsPoisha: 0, netPoisha: 78_000_00, status: "paid", paidOn: "2026-01-04" },
  ];

  it("lists years newest first and totals what was paid", () => {
    expect(salaryYears(months)).toEqual(["2026", "2025"]);
    expect(salaryTotals(months)).toEqual({ paidNetPoisha: 1_63_000_00, paidMonths: 2, pending: months[0] });
  });
});
