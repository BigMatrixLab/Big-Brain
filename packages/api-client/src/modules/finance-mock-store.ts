import type { BudgetHeadName, DayKey, EntityId, ExpenseRequestStatus, FinanceTransaction, PersonRef } from "@big-brain/types";
import { requestCategoryOf } from "@big-brain/shared";
import { people, personRef, projectSeeds } from "../mock/fixtures";
import { monthName, shiftMonth } from "./finance-rules";
import { CURRENT_MONTH, FUND_SEEDS, type FinanceStore, type FundRowMock, type HeadRow, INCOME, MOCK_TODAY, type MonthRow, PROJECT_FOR_FUND, type RequestRow, SPEND, WINDOW, dayIn, projectRef, receiptFor, stamp, taka } from "./finance-mock-seeds";
import { numberMissing } from "./finance-mock-helpers";

export function headId(fundId: string, name: BudgetHeadName): string {
  return `head_${fundId.replace(/^fund_/, "")}_${name.toLowerCase().replace(/\s+/g, "_")}`;
}

export function seedTransactions(heads: HeadRow[]): FinanceTransaction[] {
  const tanvir = personRef("usr_tanvir");
  const rafi = personRef("usr_rafi");
  const out: FinanceTransaction[] = [];
  let n = 0;
  const push = (t: Omit<FinanceTransaction, "id" | "createdAt" | "voidedAt" | "voidedBy" | "voidReason" | "expenseRequestId" | "createdBy" | "expenseNo" | "receiptRef"> & { createdBy?: PersonRef }) => {
    n += 1;
    out.push({
      id: `txn_${String(n).padStart(4, "0")}`,
      createdAt: stamp(t.occurredOn, 15),
      createdBy: t.createdBy ?? (n % 4 === 0 ? rafi : tanvir),
      expenseRequestId: null,
      expenseNo: null,
      receiptRef: null,
      voidedAt: null,
      voidedBy: null,
      voidReason: null,
      ...t,
    });
  };
  for (const [fundId, entries] of Object.entries(INCOME)) {
    for (const [mi, day, amount, description, from] of entries) {
      const month = WINDOW[mi] ?? CURRENT_MONTH;
      push({ fundId, direction: "income", occurredOn: dayIn(month, day), budgetHeadId: null, budgetHeadName: null, description, counterparty: from, amountPoisha: taka(amount), project: null, receipt: { name: `${description.toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 24)}-advice.pdf`, sizeBytes: 220_000, contentType: "application/pdf" }, createdBy: tanvir });
    }
  }
  for (const [fundId, byHead] of Object.entries(SPEND)) {
    for (const [name, plan] of Object.entries(byHead) as [BudgetHeadName, { amounts: number[]; lines: [string, string | null][] }][]) {
      const head = heads.find((h) => h.fundId === fundId && h.name === name);
      if (!head) continue;
      plan.amounts.forEach((amount, mi) => {
        if (amount <= 0) return;
        const month = WINDOW[mi] ?? CURRENT_MONTH;
        // Never after "today" in the current month.
        const day = month === CURRENT_MONTH ? Math.min(4 + ((mi * 3 + name.length) % 12), Number(MOCK_TODAY.slice(8))) : 3 + ((mi * 5 + name.length * 2) % 24);
        const [line, payee] = plan.lines[mi % plan.lines.length] ?? ["Expense", null];
        const description = name === "Salary" ? `${line}, ${monthName(month)}` : line;
        push({
          fundId,
          direction: "expense",
          occurredOn: dayIn(month, day),
          budgetHeadId: head.id,
          budgetHeadName: name,
          description,
          counterparty: payee,
          amountPoisha: taka(amount),
          project: projectRef(PROJECT_FOR_FUND[fundId]),
          receipt: name === "Salary" ? null : receiptFor(description, n),
        });
      });
    }
  }
  // A duplicate bill found and voided in August (why August was reopened once).
  const travel = heads.find((h) => h.fundId === "fund_lab_grant" && h.name === "Travel");
  if (travel) {
    push({ fundId: "fund_lab_grant", direction: "expense", occurredOn: dayIn(WINDOW[2] ?? CURRENT_MONTH, 21), budgetHeadId: travel.id, budgetHeadName: "Travel", description: "Bus fares to Sylhet field site", counterparty: "Surma Transport", amountPoisha: taka(18_400), project: projectRef("prj_monsoon"), receipt: receiptFor("bus fares duplicate", 7) });
    const dup = out[out.length - 1];
    if (dup) {
      dup.voidedAt = stamp(dayIn(WINDOW[3] ?? CURRENT_MONTH, 2), 12);
      dup.voidedBy = tanvir;
      dup.voidReason = "Duplicate of the bill entered on the 13th.";
    }
  }
  return out;
}

/** `decider` approves (or rejects) and pays; Tanvir by default. A Superadmin's own requests need another Superadmin. */
export type RequestSeed = [id: number, requester: string, purpose: string, amountTaka: number, expenseDate: DayKey, project: string | null, head: BudgetHeadName | null, status: ExpenseRequestStatus, extra?: { reason?: string; payFund?: string; daysToDecide?: number; other?: string; decider?: string }];

export const REQUEST_SEEDS: RequestSeed[] = [
  [168, "usr_nadia", "Sample bottles and labels", 2_350, "2026-06-11", "prj_monsoon", "Field work", "paid", { payFund: "fund_lab_grant" }],
  [171, "usr_karim", "Printing for client workshop", 4_800, "2026-07-08", "prj_scriptor", "Office", "paid", { payFund: "fund_sol_operating" }],
  [174, "usr_ayesha", "Train to Sylhet for sensor install", 6_900, "2026-08-17", "prj_monsoon", "Travel", "paid", { payFund: "fund_lab_grant" }],
  [176, "usr_misbah", "CNG fares for the Scriptor client demo", 1_850, "2026-09-14", "prj_scriptor", "Travel", "paid", { payFund: "fund_sol_operating" }],
  [179, "usr_farhan", "USB-C hubs for the test bench", 7_450, "2026-09-28", "prj_scriptor", "Equipment", "paid", { payFund: "fund_sol_operating" }],
  [181, "usr_misbah", "Phones and tablets for testing", 45_000, "2026-11-10", "prj_ledger", null, "rejected", { reason: "Please split it by budget head." }],
  [184, "usr_tahmina", "Annotator snacks for recording day", 3_200.5, "2026-10-22", "prj_bangla_nlp", "Field work", "rejected", { reason: "Snacks come from the office budget. Ask Sadia to order them." }],
  [190, "usr_rafi", "Taxi to the ICT Division meeting", 1_260, "2026-10-29", "prj_monsoon", "Travel", "paid", { payFund: "fund_lab_grant" }],
  [196, "usr_imran", "Domain renewal for staging", 2_980, "2026-11-04", "prj_scriptor", "Software", "approved"],
  [198, "usr_misbah", "Figma seat for one month", 3_200, "2026-11-09", "prj_scriptor", "Software", "approved"],
  [201, "usr_nadia", "Bus fares to Sunamganj", 2_640, "2026-11-12", "prj_monsoon", "Travel", "pending"],
  [202, "usr_farhan", "Load testing tool, one month", 8_750, "2026-11-13", "prj_scriptor", "Software", "pending"],
  [203, "usr_rafi", "Mobile data for the staff survey calls", 1_500, "2026-11-14", null, "Field work", "approved", { other: "Company staff survey" }],
  [204, "usr_ayesha", "Lab reagents", 12_500, "2026-11-16", "prj_monsoon", "Equipment", "pending"],
  [205, "usr_misbah", "Lunch for the Ledger Mobile user test", 4_150, "2026-11-17", "prj_ledger", "Office", "pending"],
  // Tanvir's own requests, decided and paid by Dr Monir: one of each status, so his My requests and My account tabs have data.
  [169, "usr_tanvir", "Airport taxi for the Delta Clinic kickoff", 2_400, "2026-06-18", "prj_ledger", "Travel", "paid", { payFund: "fund_sol_operating", decider: "usr_monir" }],
  [175, "usr_tanvir", "Field visit to the Sylhet sensor sites", 9_800, "2026-08-24", "prj_monsoon", "Travel", "paid", { payFund: "fund_lab_grant", decider: "usr_monir" }],
  [182, "usr_tanvir", "Docking station for the demo room", 6_250, "2026-10-12", "prj_scriptor", "Equipment", "paid", { payFund: "fund_sol_operating", decider: "usr_monir" }],
  [187, "usr_tanvir", "Conference passes for BASIS SoftExpo", 18_000, "2026-10-20", "prj_scriptor", "Office", "rejected", { reason: "Book it through the events budget instead.", decider: "usr_monir" }],
  [193, "usr_tanvir", "Hotel in Sunamganj for the survey launch", 7_600, "2026-11-03", "prj_monsoon", "Travel", "approved", { decider: "usr_monir" }],
  [197, "usr_tanvir", "Two test phones for Ledger Mobile", 14_500, "2026-11-08", "prj_ledger", "Equipment", "approved", { decider: "usr_monir" }],
  [200, "usr_tanvir", "Office internet bill, November", 3_450, "2026-11-15", null, "Office", "pending", { other: "Office internet bill" }],
];

export function entityOfPerson(id: string): EntityId {
  return people.find((p) => p.id === id)?.entityIds[0] ?? "solutions";
}

export function seedRequests(heads: HeadRow[], funds: FinanceStore["funds"], transactions: FinanceTransaction[]): RequestRow[] {
  const tanvir = personRef("usr_tanvir");
  return REQUEST_SEEDS.map(([num, requesterId, purpose, amount, expenseDate, projectId, head, status, extra = {}]) => {
    const project = projectRef(projectId);
    const seed = projectSeeds.find((p) => p.id === projectId);
    const submitted = stamp(expenseDate, 17);
    const decided = status === "pending" ? null : stamp(addDays(expenseDate, extra.daysToDecide ?? 1), 12);
    const decider = extra.decider ? personRef(extra.decider) : tanvir;
    const row: RequestRow = {
      id: `exp_${num}`,
      reference: `EXP-${String(num).padStart(4, "0")}`,
      purpose,
      amountPoisha: taka(amount),
      expenseDate,
      submittedAt: submitted,
      requester: personRef(requesterId),
      entityId: (seed?.entityId as EntityId | undefined) ?? entityOfPerson(requesterId),
      project,
      projectOther: project ? null : (extra.other ?? "General company expense"),
      category: requestCategoryOf(null, head),
      suggestedHead: head,
      receipt: receiptFor(purpose, num),
      status,
      decidedBy: decided ? decider : null,
      decidedAt: decided,
      rejectionReason: extra.reason ?? null,
      paidAt: null,
      paidFrom: null,
      transactionId: null,
      withdrawnAt: null,
    };
    if (status === "paid" && extra.payFund) {
      const fund = funds.find((f) => f.id === extra.payFund);
      const h = heads.find((x) => x.fundId === extra.payFund && x.name === head);
      if (fund && h) {
        const paidOn = addDays(expenseDate, 3);
        const txn: FinanceTransaction = {
          id: `txn_req_${num}`,
          fundId: fund.id,
          direction: "expense",
          occurredOn: paidOn,
          budgetHeadId: h.id,
          budgetHeadName: h.name,
          description: `${row.reference} ${purpose}`,
          counterparty: row.requester.name,
          amountPoisha: row.amountPoisha,
          project,
          receipt: row.receipt,
          createdBy: decider,
          createdAt: stamp(paidOn, 16),
          expenseRequestId: row.id,
          expenseNo: null,
          receiptRef: row.reference,
          voidedAt: null,
          voidedBy: null,
          voidReason: null,
        };
        transactions.push(txn);
        row.paidAt = txn.createdAt;
        row.paidFrom = { fundId: fund.id, fundName: fund.name, budgetHeadId: h.id, budgetHeadName: h.name };
        row.transactionId = txn.id;
      }
    }
    return row;
  });
}

export function addDays(day: DayKey, days: number): DayKey {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export function seedMonths(): MonthRow[] {
  const tanvir = personRef("usr_tanvir");
  return WINDOW.map((month, i) => {
    const closed = i < 4; // Jun to Sep closed; October ended but open; November is the current month.
    const next = shiftMonth(month, 1);
    return {
      month,
      status: closed ? "closed" : "open",
      closedAt: closed ? stamp(dayIn(next, i === 2 ? 9 : 5), 18) : null,
      closedBy: closed ? tanvir : null,
      reopenedAt: i === 2 ? stamp(dayIn(next, 2), 12) : null,
      reopenedBy: i === 2 ? tanvir : null,
      reopenReason: i === 2 ? "Void a duplicated travel bill." : null,
    };
  });
}

export function createStore(): FinanceStore {
  const funds: FundRowMock[] = FUND_SEEDS.map(({ heads: _heads, total, code, projectId, piUserId, assistantIds, assistantSalaries, awardId, ...rest }) => ({
    ...rest,
    totalPoisha: total,
    status: "active",
    code: code ?? null,
    projectId: projectId ?? null,
    piUserId: piUserId ?? null,
    piName: null,
    assistantIds: assistantIds ?? [],
    assistantSalaries: Object.fromEntries(Object.entries(assistantSalaries ?? {}).map(([id, takaPerMonth]) => [id, taka(takaPerMonth)])),
    awardId: awardId ?? null,
  }));
  const heads: HeadRow[] = FUND_SEEDS.flatMap((f) => f.heads.map(([name, allocated]) => ({ id: headId(f.id, name), fundId: f.id, name, allocatedPoisha: allocated })));
  const transactions = seedTransactions(heads);
  const requests = seedRequests(heads, funds, transactions);
  for (const f of funds) if (f.code) numberMissing(transactions, f.id, f.code);
  return { funds, heads, transactions, months: seedMonths(), requests, nextReference: 206 };
}

export let store: FinanceStore | null = null;

export function db(): FinanceStore {
  store ??= createStore();
  return store;
}

/** Puts the finance mock back to its fixtures, for tests. */
export function resetMockFinance(): void {
  store = null;
}
