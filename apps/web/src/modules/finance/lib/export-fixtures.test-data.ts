import type { FinanceOverview, FinanceTransaction, Fund, FundSheet, PersonRef } from "@big-brain/types";

/* Small fixtures for the export tests: the HealthTech grant from the owner's sheet, trimmed. */

export const person = (id: string, name: string) => ({ id, name, role: "Research assistant", avatarUrl: null }) as unknown as PersonRef;

export const fund: Fund = {
  id: "fund_ht",
  name: "HealthTech - Remote Patient Monitoring",
  type: "grant",
  source: "National Institutes of Health research grant",
  entityId: "lab",
  totalPoisha: 2_25_000_00,
  startsOn: "2026-02-01",
  endsOn: "2027-01-31",
  receivedPoisha: 2_25_000_00,
  spentPoisha: 30_500_00,
  balancePoisha: 1_94_500_00,
  heads: [],
  code: "HT",
  tags: ["lab_grant"],
  status: "active",
  effectiveStatus: "active",
  pi: person("usr_tahmina", "Tahmina Akter"),
  piName: null,
  ras: [person("usr_nadia", "Nadia Karim"), person("usr_ayesha", "Ayesha Siddiqua")],
  awardId: "NIH-R01-HT-2026",
  project: null,
};

const base = { fundId: "fund_ht", project: null, receipt: null, createdBy: person("usr_tanvir", "Tanvir Hasan"), createdAt: "2026-02-01T09:00:00Z", expenseRequestId: null, voidedAt: null, voidedBy: null, voidReason: null, payee: null };

function txn(over: Partial<FinanceTransaction> & Pick<FinanceTransaction, "id" | "occurredOn" | "amountPoisha">): FinanceTransaction {
  return { ...base, direction: "expense", budgetHeadId: "h1", budgetHeadName: "RA salary", description: "Salary", counterparty: null, expenseNo: null, receiptRef: null, status: "approved", ...over };
}

export const sheet: FundSheet = {
  fund,
  summary: {
    awardPoisha: 2_25_000_00,
    spentPoisha: 30_500_00,
    remainingPoisha: 1_94_500_00,
    utilisationBasisPoints: 1356,
    plannedPoisha: 0,
    pendingPoisha: 3_000_00,
    categories: [
      { id: "h1", name: "RA salary", allocatedPoisha: null, spentPoisha: 25_000_00, shareBasisPoints: 8197, removed: false },
      { id: "h2", name: "Equipment", allocatedPoisha: null, spentPoisha: 5_500_00, shareBasisPoints: 1803, removed: false },
    ],
  },
  transactions: [
    txn({ id: "t_income", direction: "income", occurredOn: "2026-02-01", amountPoisha: 2_25_000_00, budgetHeadId: null, budgetHeadName: null, description: "Grant award disbursement" }),
    txn({ id: "t2", occurredOn: "2026-03-05", amountPoisha: 5_500_00, expenseNo: "EXP-HT-002", budgetHeadId: "h2", budgetHeadName: "Equipment", description: "Pulse oximeters", counterparty: "MedSupply BD", receiptRef: "RCP-2002" }),
    txn({ id: "t1", occurredOn: "2026-02-28", amountPoisha: 25_000_00, expenseNo: "EXP-HT-001", description: "RA salary, February", payee: person("usr_nadia", "Nadia Karim"), counterparty: "Nadia Karim", receiptRef: "RCP-2001" }),
    txn({ id: "t3", occurredOn: "2026-03-10", amountPoisha: 3_000_00, expenseNo: "EXP-HT-003", budgetHeadName: "Transportation", description: "Field visit", counterparty: "Pathao", status: "pending" }),
    txn({ id: "t4", occurredOn: "2026-03-11", amountPoisha: 1_000_00, expenseNo: "EXP-HT-004", description: "Typo", voidedAt: "2026-03-12T00:00:00Z", status: "approved" }),
  ],
  closedMonths: [],
};

export const overview = {
  entity: "all",
  tag: "lab_grant",
  status: "all",
  funds: [fund, { ...fund, id: "fund_sol", name: "Solutions operating", entityId: "solutions" }],
  keyFigures: {
    totalAwardPoisha: 3_25_000_00,
    totalSpentPoisha: 80_500_00,
    remainingPoisha: 2_44_500_00,
    burnRateBasisPoints: 2477,
    activeProjects: 2,
    pendingApprovals: 3,
    pendingExpenses: 1,
    pendingExpensesPoisha: 3_000_00,
    pendingRequests: 2,
    pendingRequestsPoisha: 4_000_00,
  },
  portfolio: {
    rows: [
      { fundId: "fund_ht", name: fund.name, code: "HT", tags: ["lab_grant"], status: "active", pi: fund.pi, piName: null, ras: fund.ras, startsOn: "2026-02-01", endsOn: "2027-01-31", awardPoisha: 2_25_000_00, spentPoisha: 30_500_00, pendingPoisha: 3_000_00, remainingPoisha: 1_94_500_00, burnedBasisPoints: 1356 },
      { fundId: "fund_air", name: "Air quality", code: null, tags: ["lab_grant"], status: "planned", pi: null, piName: "Dr Rahman", ras: [], startsOn: "2027-01-01", endsOn: "2027-12-31", awardPoisha: 1_00_000_00, spentPoisha: 50_000_00, pendingPoisha: 0, remainingPoisha: 50_000_00, burnedBasisPoints: 5000 },
    ],
    total: { awardPoisha: 3_25_000_00, spentPoisha: 80_500_00, pendingPoisha: 3_000_00, remainingPoisha: 2_44_500_00, burnedBasisPoints: 2477 },
  },
  categories: {
    funds: [
      { id: "fund_ht", name: fund.name, code: "HT" },
      { id: "fund_air", name: "Air quality", code: null },
    ],
    rows: [
      { name: "RA salary", byFund: [25_000_00, 50_000_00], totalPoisha: 75_000_00, shareBasisPoints: 9317 },
      { name: "Equipment", byFund: [5_500_00, 0], totalPoisha: 5_500_00, shareBasisPoints: 683 },
    ],
    totalsByFund: [30_500_00, 50_000_00],
    totalPoisha: 80_500_00,
  },
} as unknown as FinanceOverview;
