import { schema } from "@big-brain/db";
import type { ExpenseRequest, FinanceMonth, FinanceOverview, FinanceTransaction, Fund, FundExport, FundSheet, Payslip, SalaryMonth } from "@big-brain/types";
import { and, eq, like } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { seed as financeSeed } from "../src/modules/finance/seed";
import { seed as projectsSeed } from "../src/modules/projects/seed";
import { clock } from "../src/modules/finance/rules";
import { currentMonthlySalaryPoisha, financeSummary, pendingApprovals } from "../src/modules/finance/service";
import { call, db, json, seedModule, seedPeople } from "./helpers";

// Finance (testing.md): integer poisha, head remaining, closed months, request flow, permissions, audit, CSV.
// The clock is fixed at the fixtures' "now": Wed 18 Nov 2026 in Dhaka, so October has ended and November has not.

const TANVIR = "usr_tanvir";
const MONIR = "usr_monir";
const MISBAH = "usr_misbah";
const NADIA = "usr_nadia";
const FARHAN = "usr_farhan";
const FUND = "fund_sol_operating";

interface ErrorBody {
  error: { code: string; message: string; details: Record<string, unknown> };
}

async function errorOf(method: string, path: string, options: { as?: string; body?: unknown } = {}): Promise<{ status: number; body: ErrorBody }> {
  const res = await call(method, path, options);
  return { status: res.status, body: (await res.json()) as ErrorBody };
}

async function auditActions(): Promise<string[]> {
  return (await db().select({ action: schema.auditLog.action }).from(schema.auditLog).all()).map((r) => r.action);
}

beforeAll(async () => {
  clock.now = () => Date.parse("2026-11-18T04:30:00Z");
  await seedPeople();
  await seedModule(projectsSeed);
  await seedModule(financeSeed);
});

describe("totals", () => {
  it("sums integer poisha over non-voided rows and matches SQL", async () => {
    const overview = await json<FinanceOverview>("GET", "/api/v1/finance/overview", { as: TANVIR });
    expect(overview.funds).toHaveLength(4);
    for (const fund of overview.funds) {
      for (const n of [fund.totalPoisha, fund.receivedPoisha, fund.spentPoisha, fund.balancePoisha, ...fund.heads.flatMap((h) => [h.allocatedPoisha, h.spentPoisha, h.remainingPoisha])]) {
        expect(Number.isSafeInteger(n)).toBe(true);
      }
      expect(fund.balancePoisha).toBe(fund.receivedPoisha - fund.spentPoisha);
      expect(fund.heads.reduce((n, h) => n + h.spentPoisha, 0)).toBe(fund.spentPoisha);
      const rows = await db().select().from(schema.transactions).where(eq(schema.transactions.fundId, fund.id)).all();
      const counted = rows.filter((r) => r.voidedAt === null);
      expect(fund.spentPoisha).toBe(counted.filter((r) => r.direction === "expense").reduce((n, r) => n + r.amountPoisha, 0));
      expect(fund.receivedPoisha).toBe(counted.filter((r) => r.direction === "income").reduce((n, r) => n + r.amountPoisha, 0));
    }
    expect(overview.receivedPoisha).toBe(overview.funds.reduce((n, f) => n + f.receivedPoisha, 0));
    expect(overview.spentPoisha + overview.balancePoisha).toBe(overview.receivedPoisha);
    // The voided duplicate bill (18,400 taka) is on the sheet but counts for nothing.
    const sheet = await json<FundSheet>("GET", "/api/v1/funds/fund_lab_grant", { as: TANVIR });
    const voided = sheet.transactions.filter((t) => t.voidedAt);
    expect(voided).toHaveLength(1);
    expect(voided[0]?.voidReason).toContain("Duplicate");
    expect(sheet.fund.heads.find((h) => h.name === "Travel")?.spentPoisha).toBe(
      sheet.transactions.filter((t) => !t.voidedAt && t.budgetHeadName === "Travel").reduce((n, t) => n + t.amountPoisha, 0),
    );
  });

  it("computes budget head remaining and flags an overspend", async () => {
    const before = await json<Fund[]>("GET", "/api/v1/funds?entity=lab", { as: TANVIR });
    const seedFund = before.find((f) => f.id === "fund_lab_seed");
    const office = seedFund?.heads.find((h) => h.name === "Office");
    if (!office) throw new Error("seed head missing");
    expect(office.remainingPoisha).toBe(office.allocatedPoisha - office.spentPoisha);
    expect(office.remainingPoisha).toBeGreaterThan(0);
    // 20 lakh taka against a 3 lakh head.
    await json<FinanceTransaction>("POST", "/api/v1/funds/fund_lab_seed/transactions", {
      as: TANVIR,
      body: { direction: "expense", occurredOn: "2026-11-10", budgetHeadId: office.id, description: "Lab fit-out", amountPoisha: 2_000_000_00 },
    });
    const after = await json<Fund[]>("GET", "/api/v1/funds?entity=lab", { as: TANVIR });
    const head = after.find((f) => f.id === "fund_lab_seed")?.heads.find((h) => h.id === office.id);
    expect(head?.spentPoisha).toBe(office.spentPoisha + 2_000_000_00);
    expect(head?.remainingPoisha).toBe(office.allocatedPoisha - office.spentPoisha - 2_000_000_00);
    expect(head?.remainingPoisha).toBeLessThan(0);
  });

  it("filters the overview by entity and lists six months oldest first", async () => {
    const lab = await json<FinanceOverview>("GET", "/api/v1/finance/overview?entity=lab", { as: TANVIR });
    expect(lab.funds.map((f) => f.entityId)).toEqual(["lab", "lab"]);
    expect(lab.months.map((m) => m.month)).toEqual(["2026-06", "2026-07", "2026-08", "2026-09", "2026-10", "2026-11"]);
    expect(lab.months.map((m) => m.status)).toEqual(["closed", "closed", "closed", "closed", "open", "open"]);
    expect(lab.closedThrough).toBe("2026-09");
    expect(lab.months[5]?.current).toBe(true);
    expect(lab.pendingRequests).toBe(2);
  });
});

describe("closed months", () => {
  it("refuses add, edit and void in a closed month", async () => {
    const sheet = await json<FundSheet>("GET", `/api/v1/funds/${FUND}`, { as: TANVIR });
    expect(sheet.closedMonths.sort()).toEqual(["2026-06", "2026-07", "2026-08", "2026-09"]);
    const head = sheet.fund.heads[0];
    const inSeptember = sheet.transactions.find((t) => t.occurredOn.startsWith("2026-09") && t.direction === "expense" && !t.voidedAt);
    if (!head || !inSeptember) throw new Error("seed data missing");
    const body = { direction: "expense", occurredOn: "2026-09-10", budgetHeadId: head.id, description: "Late bill", amountPoisha: 5_000 };

    const add = await errorOf("POST", `/api/v1/funds/${FUND}/transactions`, { as: TANVIR, body });
    expect(add.status).toBe(409);
    expect(add.body.error.code).toBe("conflict");

    const edit = await errorOf("PATCH", `/api/v1/transactions/${inSeptember.id}`, { as: TANVIR, body: { ...body, occurredOn: inSeptember.occurredOn, budgetHeadId: inSeptember.budgetHeadId } });
    expect(edit.body.error.code).toBe("conflict");

    const voidIt = await errorOf("POST", `/api/v1/transactions/${inSeptember.id}/void`, { as: TANVIR, body: { reason: "Mistake" } });
    expect(voidIt.body.error.code).toBe("conflict");
  });

  it("refuses moving an open transaction into a closed month", async () => {
    const created = await json<FinanceTransaction>("POST", `/api/v1/funds/${FUND}/transactions`, {
      as: TANVIR,
      body: { direction: "income", occurredOn: "2026-11-02", description: "Retainer top-up", counterparty: "Scriptor customers", amountPoisha: 1_00_000 },
    });
    const move = await errorOf("PATCH", `/api/v1/transactions/${created.id}`, { as: TANVIR, body: { direction: "income", occurredOn: "2026-09-02", description: "Retainer top-up", amountPoisha: 1_00_000 } });
    expect(move.body.error.code).toBe("conflict");
    const edited = await json<FinanceTransaction>("PATCH", `/api/v1/transactions/${created.id}`, { as: TANVIR, body: { direction: "income", occurredOn: "2026-11-03", description: "Retainer top-up", amountPoisha: 1_25_000 } });
    expect(edited.amountPoisha).toBe(1_25_000);
    expect(edited.occurredOn).toBe("2026-11-03");
    const history = await db().select().from(schema.transactionHistory).where(eq(schema.transactionHistory.transactionId, created.id)).all();
    expect(history.map((h) => h.action).sort()).toEqual(["created", "edited"]);
    const voided = await json<FinanceTransaction>("POST", `/api/v1/transactions/${created.id}/void`, { as: TANVIR, body: { reason: "Entered twice" } });
    expect(voided.voidedAt).not.toBeNull();
    expect(voided.voidReason).toBe("Entered twice");
    expect((await errorOf("POST", `/api/v1/transactions/${created.id}/void`, { as: TANVIR, body: { reason: "Again" } })).body.error.code).toBe("conflict");
  });

  it("refuses a future date and an expense without a head", async () => {
    const future = await errorOf("POST", `/api/v1/funds/${FUND}/transactions`, { as: TANVIR, body: { direction: "income", occurredOn: "2026-11-25", description: "x", amountPoisha: 100 } });
    expect(future.body.error.code).toBe("invalid_input");
    const noHead = await errorOf("POST", `/api/v1/funds/${FUND}/transactions`, { as: TANVIR, body: { direction: "expense", occurredOn: "2026-11-05", description: "x", amountPoisha: 100 } });
    expect(noHead.body.error.details).toHaveProperty("budgetHeadId");
    const floaty = await errorOf("POST", `/api/v1/funds/${FUND}/transactions`, { as: TANVIR, body: { direction: "income", occurredOn: "2026-11-05", description: "x", amountPoisha: 10.5 } });
    expect(floaty.body.error.code).toBe("invalid_input");
  });

  it("closes months in order, only after they end, and reopening needs a reason", async () => {
    // November has not ended.
    expect((await errorOf("POST", "/api/v1/finance/months/2026-11/close", { as: TANVIR })).body.error.message).toContain("has not ended");
    // Already closed.
    expect((await errorOf("POST", "/api/v1/finance/months/2026-09/close", { as: TANVIR })).body.error.code).toBe("conflict");
    // Reopen needs a reason.
    const noReason = await errorOf("POST", "/api/v1/finance/months/2026-08/reopen", { as: TANVIR, body: { reason: "  " } });
    expect(noReason.status).toBe(400);
    expect(noReason.body.error.code).toBe("invalid_input");
    // Reopen August, then October cannot close ahead of it.
    const reopened = await json<FinanceMonth>("POST", "/api/v1/finance/months/2026-08/reopen", { as: TANVIR, body: { reason: "Correct a payee name." } });
    expect(reopened.status).toBe("open");
    expect(reopened.reopenReason).toBe("Correct a payee name.");
    const order = await errorOf("POST", "/api/v1/finance/months/2026-10/close", { as: TANVIR });
    expect(order.body.error.code).toBe("conflict");
    expect(order.body.error.message).toContain("August 2026");
    // Close August again, then October (September is closed).
    expect((await json<FinanceMonth>("POST", "/api/v1/finance/months/2026-08/close", { as: TANVIR })).status).toBe("closed");
    const october = await json<FinanceMonth>("POST", "/api/v1/finance/months/2026-10/close", { as: TANVIR });
    expect(october.status).toBe("closed");
    expect(october.closedBy?.id).toBe(TANVIR);
    expect(october.expensePoisha).toBeGreaterThan(0);
    const months = await json<FinanceMonth[]>("GET", "/api/v1/finance/months", { as: TANVIR });
    expect(months.map((m) => m.status)).toEqual(["closed", "closed", "closed", "closed", "closed", "open"]);
    const history = await db().select().from(schema.financeMonthHistory).where(eq(schema.financeMonthHistory.month, "2026-08")).all();
    expect(history.some((h) => h.action === "reopened" && h.reason === "Correct a payee name.")).toBe(true);
    // October is closed now: an October entry is refused.
    const late = await errorOf("POST", `/api/v1/funds/${FUND}/transactions`, { as: TANVIR, body: { direction: "income", occurredOn: "2026-10-30", description: "x", amountPoisha: 100 } });
    expect(late.body.error.code).toBe("conflict");
  });
});

describe("expense requests", () => {
  let request: ExpenseRequest;

  it("submits, notifies Superadmins, and appears in the requester's list", async () => {
    const options = await json<{ projects: { id: string }[]; heads: string[] }>("GET", "/api/v1/me/expense-requests/options", { as: MISBAH });
    expect(options.projects.map((p) => p.id).sort()).toEqual(["prj_ledger", "prj_scriptor"]);
    expect(options.heads).not.toContain("Salary");
    request = await json<ExpenseRequest>("POST", "/api/v1/me/expense-requests", {
      as: MISBAH,
      body: { purpose: "Domain renewal for the demo site", amountPoisha: 4_500_00, expenseDate: "2026-11-17", category: "other", projectId: "prj_scriptor", suggestedHead: "Software", receipt: { name: "domain.pdf", sizeBytes: 90_000, contentType: "application/pdf" } },
    });
    expect(request.status).toBe("pending");
    expect(request.reference).toBe("EXP-0206");
    expect(request.project?.name).toBe("Scriptor");
    expect(request.receipt.name).toBe("domain.pdf");
    expect(request).toMatchObject({ category: "other", projectOther: null, suggestedHead: "Software" });
    const notes = await db().select().from(schema.notifications).where(eq(schema.notifications.kind, "expense_submitted")).all();
    expect(notes.map((n) => n.userId).sort()).toEqual([MONIR, TANVIR]);
    const mine = await json<ExpenseRequest[]>("GET", "/api/v1/me/expense-requests", { as: MISBAH });
    expect(mine[0]?.id).toBe(request.id);
    // Not one of her projects.
    const bad = await errorOf("POST", "/api/v1/me/expense-requests", {
      as: MISBAH,
      body: { purpose: "Field trip", amountPoisha: 1_000, expenseDate: "2026-11-17", category: "data_collection", projectId: "prj_monsoon", receipt: { name: "r.jpg", sizeBytes: 1, contentType: "image/jpeg" } },
    });
    expect(bad.body.error.details).toHaveProperty("projectId");
  });

  it("lets the requester withdraw and restore while pending", async () => {
    const extra = await json<ExpenseRequest>("POST", "/api/v1/me/expense-requests", {
      as: MISBAH,
      body: { purpose: "Parking", amountPoisha: 500_00, expenseDate: "2026-11-17", category: "transportation", projectOther: "Client meeting", receipt: { name: "p.jpg", sizeBytes: 1, contentType: "image/jpeg" } },
    });
    const res = await call("DELETE", `/api/v1/me/expense-requests/${extra.id}`, { as: MISBAH });
    expect(res.status).toBe(204);
    expect((await json<ExpenseRequest[]>("GET", "/api/v1/me/expense-requests", { as: MISBAH })).some((r) => r.id === extra.id)).toBe(false);
    expect((await json<ExpenseRequest>("POST", `/api/v1/me/expense-requests/${extra.id}/restore`, { as: MISBAH })).id).toBe(extra.id);
    expect((await json<ExpenseRequest[]>("GET", "/api/v1/me/expense-requests", { as: MISBAH })).some((r) => r.id === extra.id)).toBe(true);
    // Someone else's request is not found; a paid one cannot be withdrawn.
    expect((await errorOf("DELETE", `/api/v1/me/expense-requests/${extra.id}`, { as: NADIA })).status).toBe(404);
    expect((await errorOf("DELETE", "/api/v1/me/expense-requests/exp_176", { as: MISBAH })).body.error.code).toBe("conflict");
  });

  it("refuses an approval by the requester, then approves, rejects and pays", async () => {
    const own = await json<ExpenseRequest>("POST", "/api/v1/me/expense-requests", {
      as: TANVIR,
      body: { purpose: "Taxi to the bank", amountPoisha: 800_00, expenseDate: "2026-11-17", category: "transportation", projectOther: "Bank visit", receipt: { name: "t.jpg", sizeBytes: 1, contentType: "image/jpeg" } },
    });
    const self = await errorOf("POST", `/api/v1/expense-requests/${own.id}/approve`, { as: TANVIR });
    expect(self.status).toBe(403);
    expect(self.body.error.code).toBe("forbidden");
    expect((await json<ExpenseRequest>("POST", `/api/v1/expense-requests/${own.id}/approve`, { as: MONIR })).status).toBe("approved");

    // Approve, then mark paid from the operating fund.
    const approved = await json<ExpenseRequest>("POST", `/api/v1/expense-requests/${request.id}/approve`, { as: TANVIR });
    expect(approved.status).toBe("approved");
    expect(approved.decidedBy?.id).toBe(TANVIR);
    expect((await errorOf("POST", `/api/v1/expense-requests/${request.id}/approve`, { as: TANVIR })).body.error.code).toBe("conflict");
    const before = await json<FundSheet>("GET", `/api/v1/funds/${FUND}`, { as: TANVIR });
    const software = before.fund.heads.find((h) => h.name === "Software");
    if (!software) throw new Error("head missing");
    const paid = await json<ExpenseRequest>("POST", `/api/v1/expense-requests/${request.id}/mark-paid`, { as: MONIR, body: { fundId: FUND, budgetHeadId: software.id } });
    expect(paid.status).toBe("paid");
    expect(paid.paidFrom).toMatchObject({ fundId: FUND, budgetHeadId: software.id, budgetHeadName: "Software" });
    const after = await json<FundSheet>("GET", `/api/v1/funds/${FUND}`, { as: TANVIR });
    const txn = after.transactions.find((t) => t.expenseRequestId === request.id);
    expect(txn).toMatchObject({ id: paid.transactionId, direction: "expense", occurredOn: "2026-11-18", amountPoisha: 4_500_00, budgetHeadName: "Software" });
    expect(txn?.description).toBe("EXP-0206 Domain renewal for the demo site");
    expect(txn?.receipt?.name).toBe("domain.pdf");
    expect(after.fund.heads.find((h) => h.id === software.id)?.spentPoisha).toBe(software.spentPoisha + 4_500_00);
    expect((await errorOf("POST", `/api/v1/expense-requests/${request.id}/mark-paid`, { as: MONIR, body: { fundId: FUND, budgetHeadId: software.id } })).body.error.code).toBe("conflict");

    // The requester heard about each step; a rejection carries its reason.
    const kinds = (await db().select().from(schema.notifications).where(eq(schema.notifications.userId, MISBAH)).all()).map((n) => n.kind);
    expect(kinds).toEqual(expect.arrayContaining(["expense_approved", "expense_paid"]));
    const emails = await db().select().from(schema.outbox).where(and(eq(schema.outbox.channel, "email"), like(schema.outbox.recipient, "misbah%"))).all();
    expect(emails.length).toBeGreaterThanOrEqual(2);
    const noReason = await errorOf("POST", "/api/v1/expense-requests/exp_202/reject", { as: TANVIR, body: { reason: "" } });
    expect(noReason.body.error.code).toBe("invalid_input");
    const rejected = await json<ExpenseRequest>("POST", "/api/v1/expense-requests/exp_202/reject", { as: TANVIR, body: { reason: "Use the free tier first." } });
    expect(rejected.status).toBe("rejected");
    expect(rejected.rejectionReason).toBe("Use the free tier first.");
    expect(await auditActions()).toContain("finance.expense_decided");
  });

  it("lists all requests for Superadmins, pending first, with filters", async () => {
    const all = await json<ExpenseRequest[]>("GET", "/api/v1/expense-requests", { as: TANVIR });
    expect(all.length).toBeGreaterThan(10);
    const firstNonPending = all.findIndex((r) => r.status !== "pending");
    expect(all.slice(firstNonPending).every((r) => r.status !== "pending")).toBe(true);
    const lab = await json<ExpenseRequest[]>("GET", "/api/v1/expense-requests?entity=lab&status=pending", { as: TANVIR });
    expect(lab.map((r) => r.id).sort()).toEqual(["exp_201", "exp_204"]);
    const byProject = await json<ExpenseRequest[]>("GET", "/api/v1/expense-requests?project=prj_ledger", { as: TANVIR });
    expect(byProject.every((r) => r.project?.id === "prj_ledger")).toBe(true);
  });

  it("needs a category, and a project or Other with a note", async () => {
    const base = { purpose: "Bus fares", amountPoisha: 300_00, expenseDate: "2026-11-17", category: "transportation", receipt: { name: "b.jpg", sizeBytes: 1, contentType: "image/jpeg" } };
    const noCategory = await errorOf("POST", "/api/v1/me/expense-requests", { as: MISBAH, body: { ...base, category: undefined, projectId: "prj_scriptor" } });
    expect(noCategory.body.error.details).toHaveProperty("category");
    const salary = await errorOf("POST", "/api/v1/me/expense-requests", { as: MISBAH, body: { ...base, category: "salary", projectId: "prj_scriptor" } });
    expect(salary.body.error.details).toHaveProperty("category");
    for (const body of [base, { ...base, projectOther: "  " }, { ...base, projectId: "prj_scriptor", projectOther: "Office" }]) {
      const bad = await errorOf("POST", "/api/v1/me/expense-requests", { as: MISBAH, body });
      expect(bad.status).toBe(400);
      expect(bad.body.error.details).toHaveProperty("projectOther");
    }
    const other = await json<ExpenseRequest>("POST", "/api/v1/me/expense-requests", { as: MISBAH, body: { ...base, projectOther: "  Office move  " } });
    expect(other).toMatchObject({ project: null, projectOther: "Office move", category: "transportation", suggestedHead: "Travel" });
    await call("DELETE", `/api/v1/me/expense-requests/${other.id}`, { as: MISBAH });
  });

  it("pays a pending request right away, approving it in the same batch, never the requester's own", async () => {
    const sheet = await json<FundSheet>("GET", "/api/v1/funds/fund_lab_grant", { as: TANVIR });
    const travel = sheet.fund.heads.find((h) => h.name === "Travel");
    if (!travel) throw new Error("head missing");
    const paid = await json<ExpenseRequest>("POST", "/api/v1/expense-requests/exp_201/mark-paid", { as: TANVIR, body: { fundId: "fund_lab_grant", budgetHeadId: travel.id } });
    expect(paid).toMatchObject({ status: "paid", decidedBy: { id: TANVIR }, paidFrom: { budgetHeadId: travel.id } });
    expect(paid.decidedAt).not.toBeNull();
    const history = await db().select().from(schema.expenseRequestHistory).where(eq(schema.expenseRequestHistory.expenseRequestId, "exp_201")).all();
    expect(history.map((h) => h.action)).toEqual(expect.arrayContaining(["approved", "paid"]));
    const after = await json<FundSheet>("GET", "/api/v1/funds/fund_lab_grant", { as: TANVIR });
    expect(after.fund.spentPoisha - sheet.fund.spentPoisha).toBe(paid.amountPoisha);

    const own = await json<ExpenseRequest>("POST", "/api/v1/me/expense-requests", {
      as: TANVIR,
      body: { purpose: "Courier", amountPoisha: 200_00, expenseDate: "2026-11-17", category: "other", projectOther: "Bank papers", receipt: { name: "c.jpg", sizeBytes: 1, contentType: "image/jpeg" } },
    });
    const self = await errorOf("POST", `/api/v1/expense-requests/${own.id}/mark-paid`, { as: TANVIR, body: { fundId: FUND, budgetHeadId: travel.id } });
    expect(self.status).toBe(403);
    expect((await json<ExpenseRequest>("GET", `/api/v1/expense-requests/${own.id}`, { as: TANVIR })).status).toBe("pending");
  });
});

interface AccountBody {
  rows: { person: { id: string }; project: { id: string; name: string } | null; totalPoisha: number; paidPoisha: number; duePoisha: number; requests: number }[];
  totalPoisha: number;
  paidPoisha: number;
  duePoisha: number;
}

describe("expense accounts", () => {
  it("keeps each member's total, paid and due per project, apart from salary", async () => {
    // Misbah on Scriptor: EXP-0176 paid 1,850 and EXP-0206 paid 4,500 (above); EXP-0198 approved 3,200. Pending and rejected do not count.
    const mine = await json<AccountBody>("GET", "/api/v1/me/expense-account", { as: MISBAH });
    expect(mine).toMatchObject({ totalPoisha: 9_550_00, paidPoisha: 6_350_00, duePoisha: 3_200_00 });
    expect(mine.rows).toEqual([expect.objectContaining({ project: { id: "prj_scriptor", name: "Scriptor" }, requests: 3 })]);
  });

  it("lists every member by project for Superadmins only, Other last, and audits the view", async () => {
    const all = await json<AccountBody>("GET", "/api/v1/expense-accounts", { as: TANVIR });
    const names = all.rows.map((r) => r.project?.name ?? "Other");
    const projectNames = names.slice(0, names.indexOf("Other"));
    expect(names.at(-1)).toBe("Other");
    expect(projectNames).toEqual([...projectNames].sort((a, b) => a.localeCompare(b)));
    expect(all.totalPoisha).toBe(all.rows.reduce((n, r) => n + r.totalPoisha, 0));
    expect(all.paidPoisha + all.duePoisha).toBe(all.totalPoisha);
    for (const r of all.rows) expect(r.paidPoisha + r.duePoisha).toBe(r.totalPoisha);
    const other = await json<AccountBody>("GET", "/api/v1/expense-accounts?project=other", { as: TANVIR });
    expect(other.rows.every((r) => r.project === null)).toBe(true);
    expect(other.rows.some((r) => r.person.id === "usr_rafi")).toBe(true);
    const views = await db().select().from(schema.auditLog).where(and(eq(schema.auditLog.action, "finance.record_viewed"), eq(schema.auditLog.targetLabel, "Expense accounts"))).all();
    expect(views.length).toBeGreaterThanOrEqual(2);
    expect((await call("GET", "/api/v1/me/expense-account")).status).toBe(401);
  });

  it("splits overview spending by project and sheet category", async () => {
    const overview = await json<FinanceOverview>("GET", "/api/v1/finance/overview", { as: TANVIR });
    expect(overview.byProject.reduce((n, p) => n + p.totalPoisha, 0)).toBe(overview.spentPoisha);
    for (const p of overview.byProject) expect(Object.values(p.byCategory).reduce((n, v) => n + v, 0)).toBe(p.totalPoisha);
    expect(overview.byProject.at(-1)?.project).toBeNull();
  });
});

describe("permissions and audit", () => {
  it("gives Members not_found on others' requests and forbidden on funds", async () => {
    expect((await errorOf("GET", "/api/v1/expense-requests/exp_201", { as: MISBAH })).status).toBe(404);
    expect((await json<ExpenseRequest>("GET", "/api/v1/expense-requests/exp_198", { as: MISBAH })).requester.id).toBe(MISBAH);
    for (const path of ["/api/v1/funds", `/api/v1/funds/${FUND}`, "/api/v1/finance/overview", "/api/v1/finance/months", `/api/v1/funds/${FUND}/export?format=csv`, "/api/v1/expense-requests", "/api/v1/expense-accounts"]) {
      for (const as of [MISBAH, FARHAN]) expect((await errorOf("GET", path, { as })).status).toBe(403);
    }
    expect((await errorOf("POST", `/api/v1/funds/${FUND}/transactions`, { as: FARHAN, body: { direction: "income", occurredOn: "2026-11-05", description: "x", amountPoisha: 100 } })).status).toBe(403);
    expect((await errorOf("POST", "/api/v1/expense-requests/exp_201/approve", { as: FARHAN })).status).toBe(403);
    expect((await errorOf("POST", "/api/v1/finance/months/2026-10/reopen", { as: MISBAH, body: { reason: "x" } })).status).toBe(403);
    expect((await call("GET", "/api/v1/funds")).status).toBe(401);
  });

  it("writes audit rows for views and changes", async () => {
    await json("GET", `/api/v1/funds/${FUND}`, { as: MONIR });
    await json("GET", "/api/v1/expense-requests/exp_198", { as: MONIR });
    const actions = await auditActions();
    for (const a of ["finance.record_viewed", "finance.transaction_created", "finance.transaction_edited", "finance.month_closed", "finance.month_reopened", "finance.expense_decided"]) {
      expect(actions).toContain(a);
    }
    const views = await db().select().from(schema.auditLog).where(and(eq(schema.auditLog.action, "finance.record_viewed"), eq(schema.auditLog.actorId, MONIR))).all();
    expect(views.some((v) => v.targetType === "expense" && v.targetLabel === "EXP-0198")).toBe(true);
    // Opening your own request is not audited.
    const own = await db().select().from(schema.auditLog).where(and(eq(schema.auditLog.action, "finance.record_viewed"), eq(schema.auditLog.actorId, MISBAH))).all();
    expect(own).toHaveLength(0);
  });
});

describe("export", () => {
  it("returns a CSV in taka with voided rows marked and totals that match the sheet", async () => {
    const out = await json<FundExport>("GET", "/api/v1/funds/fund_lab_grant/export?format=csv", { as: TANVIR });
    expect(out.fileName).toBe("lab-research-grant-2026-2026-11-18.csv");
    const lines = out.csv.trimEnd().split("\r\n");
    expect(lines[0]).toBe("Expense ID,Date,Type,Category,Budget head,Description,Vendor / payee,Project,Receipt ref,Entered by,Amount (BDT),Status");
    expect(lines.some((l) => /^EXP-LAB-\d{3},.*,Expense,Transportation,Travel,/.test(l))).toBe(true);
    expect(lines.some((l) => l.endsWith(",Voided"))).toBe(true);
    expect(lines.some((l) => l.endsWith(",Closed month"))).toBe(true);
    const sheet = await json<FundSheet>("GET", "/api/v1/funds/fund_lab_grant", { as: TANVIR });
    const taka = (p: number) => `${Math.floor(p / 100)}.${String(p % 100).padStart(2, "0")}`;
    expect(lines.some((l) => l.includes("Total received") && l.includes(taka(sheet.fund.receivedPoisha)))).toBe(true);
    expect(lines.some((l) => l.includes("Balance") && l.includes(taka(sheet.fund.balancePoisha)))).toBe(true);
    expect(await auditActions()).toContain("finance.record_viewed");
  });
});

describe("salary", () => {
  it("lists my months newest first and shows a payslip whose lines add up", async () => {
    const months = await json<SalaryMonth[]>("GET", "/api/v1/me/salary", { as: MISBAH });
    expect(months[0]).toMatchObject({ month: "2026-11", status: "pending", paidOn: null, grossPoisha: 85_000_00 });
    expect(months[1]).toMatchObject({ month: "2026-10", status: "paid" });
    expect(months.map((m) => m.month)).toEqual([...months.map((m) => m.month)].sort().reverse());
    const old = months.find((m) => m.month === "2026-06");
    expect(old?.grossPoisha).toBe(78_000_00);
    const slip = await json<Payslip>("GET", `/api/v1/me/salary/${months[1]?.id}`, { as: MISBAH });
    expect(slip.lines.reduce((n, l) => n + (l.kind === "earning" ? l.amountPoisha : -l.amountPoisha), 0)).toBe(slip.netPoisha);
    expect(slip.person.id).toBe(MISBAH);
    expect((await json<Payslip>("GET", `/api/v1/me/salary/${months[0]?.id}`, { as: MISBAH })).status).toBe("pending");
    // Not someone else's.
    expect((await errorOf("GET", `/api/v1/me/salary/${months[1]?.id}`, { as: NADIA })).status).toBe(404);
  });

  it("exposes the current monthly salary to other modules", async () => {
    expect(await currentMonthlySalaryPoisha(db(), MISBAH)).toBe(85_000_00);
    expect(await currentMonthlySalaryPoisha(db(), "usr_ruma")).toBeNull();
  });
});

describe("dashboard services", () => {
  it("summarises funds and pending approvals", async () => {
    const { funds } = await financeSummary(db());
    expect(funds).toHaveLength(4);
    expect(funds[0]?.heads.length).toBeGreaterThan(0);
    expect(funds.find((f) => f.id === "fund_lab_grant")?.kind).toBe("Grant");
    expect(funds[0]?.closedThrough).toBe("2026-10");
    expect((await financeSummary(db(), "lab")).funds.map((f) => f.id)).toEqual(["fund_lab_grant", "fund_lab_seed"]);
    const pending = await pendingApprovals(db(), 2, "https://brain.test");
    expect(pending.count).toBeGreaterThanOrEqual(2);
    expect(pending.waiting).toHaveLength(2);
    expect((pending.waiting[0]?.submittedAt ?? "") <= (pending.waiting[1]?.submittedAt ?? "")).toBe(true);
    expect(Number.isSafeInteger(pending.totalPoisha)).toBe(true);
  });
});

describe("funds as grant sheets", () => {
  const body = {
    name: "HealthTech remote patient monitoring",
    type: "grant",
    source: "National Institutes of Health",
    entityId: "lab",
    totalPoisha: 2_25_000_00,
    startsOn: "2026-02-01",
    endsOn: "2027-01-31",
    code: "ht",
    projectId: "prj_monsoon",
    piUserId: MONIR,
    assistantIds: [NADIA, "usr_ayesha"],
    awardId: "NIH-R01-HT-2026",
  };

  it("creates a grant with the sheet's five categories, people and project, for Superadmins only", async () => {
    for (const as of [MISBAH, FARHAN]) expect((await errorOf("POST", "/api/v1/funds", { as, body })).status).toBe(403);
    const fund = await json<Fund>("POST", "/api/v1/funds", { as: TANVIR, body });
    expect(fund).toMatchObject({ code: "HT", awardId: "NIH-R01-HT-2026", status: "active", project: { id: "prj_monsoon" }, pi: { id: MONIR } });
    expect(fund.assistants.map((p) => p.id)).toEqual([NADIA, "usr_ayesha"]);
    expect(fund.heads.map((h) => h.name)).toEqual(expect.arrayContaining(["RA salary", "Equipment", "Data collection", "Transportation", "Others"]));
    expect((await errorOf("POST", "/api/v1/funds", { as: TANVIR, body })).body.error.code).toBe("conflict");
    expect((await errorOf("POST", "/api/v1/funds", { as: TANVIR, body: { ...body, code: "X", endsOn: "2026-01-01" } })).status).toBe(400);
    expect(await auditActions()).toContain("finance.fund_created");
  });

  it("numbers expenses per fund and keeps the receipt ref", async () => {
    const funds = await json<Fund[]>("GET", "/api/v1/funds", { as: TANVIR });
    const fund = funds.find((f) => f.code === "HT");
    if (!fund) throw new Error("fund missing");
    const data = fund.heads.find((h) => h.name === "Data collection");
    if (!data) throw new Error("head missing");
    const add = (description: string) =>
      json<FinanceTransaction>("POST", `/api/v1/funds/${fund.id}/transactions`, {
        as: TANVIR,
        body: { direction: "expense", occurredOn: "2026-11-10", budgetHeadId: data.id, description, counterparty: "Survey team", amountPoisha: 12_000_00, receiptRef: "RCP-2001" },
      });
    const first = await add("Household survey, Sunamganj");
    const second = await add("Household survey, Sylhet");
    expect(first).toMatchObject({ expenseNo: "EXP-HT-001", receiptRef: "RCP-2001", budgetHeadName: "Data collection" });
    expect(second.expenseNo).toBe("EXP-HT-002");
    const income = await json<FinanceTransaction>("POST", `/api/v1/funds/${fund.id}/transactions`, { as: TANVIR, body: { direction: "income", occurredOn: "2026-11-10", description: "Instalment 1", amountPoisha: 50_000_00 } });
    expect(income.expenseNo).toBeNull();
  });

  it("changes details, people and budgets; seeded expenses carry their numbers", async () => {
    const before = await json<FundSheet>("GET", "/api/v1/funds/fund_lab_seed", { as: TANVIR });
    expect(before.transactions.some((t) => t.direction === "expense" && t.expenseNo?.startsWith("EXP-SEED-"))).toBe(true);
    const equipment = before.fund.heads.find((h) => h.name === "Equipment");
    if (!equipment) throw new Error("head missing");
    const updated = await json<Fund>("PATCH", "/api/v1/funds/fund_lab_seed", {
      as: TANVIR,
      body: {
        name: before.fund.name,
        type: before.fund.type,
        source: before.fund.source,
        entityId: before.fund.entityId,
        totalPoisha: before.fund.totalPoisha,
        startsOn: before.fund.startsOn,
        endsOn: before.fund.endsOn,
        code: "SEED",
        piName: "Dr Outside Reviewer",
        assistantIds: ["usr_tahmina"],
        heads: [{ id: equipment.id, name: "Equipment", allocatedPoisha: 11_00_000_00 }, { name: "Transportation", allocatedPoisha: 50_000_00 }],
      },
    });
    expect(updated).toMatchObject({ pi: null, piName: "Dr Outside Reviewer" });
    expect(updated.assistants.map((p) => p.id)).toEqual(["usr_tahmina"]);
    expect(updated.heads.find((h) => h.id === equipment.id)?.allocatedPoisha).toBe(11_00_000_00);
    expect(updated.heads.some((h) => h.name === "Transportation")).toBe(true);
    expect(await auditActions()).toContain("finance.fund_edited");
    const history = await db().select().from(schema.fundHistory).where(eq(schema.fundHistory.fundId, "fund_lab_seed")).all();
    expect(history.some((h) => h.action === "edited")).toBe(true);
    expect((await errorOf("PATCH", "/api/v1/funds/fund_lab_seed", { as: MISBAH, body: { ...body, code: null } })).status).toBe(403);
  });
});
