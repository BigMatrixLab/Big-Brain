import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { ApiErrorCode } from "@big-brain/types";
import { createApiClient } from "../client";
import { ApiError } from "../errors";
import { resetMockSettings, setMockSettings } from "../mock/scenario";
import {
  closedThroughOf,
  fundCsv,
  fundTotals,
  headTotals,
  isDayLocked,
  monthOfDay,
  nextRequestStatus,
  resetMockFinance,
  salaryLines,
  shiftMonth,
  sumPoisha,
} from "./finance";

const api = createApiClient({ mode: "mock" });

const SUPERADMIN = "usr_tanvir";
const ADMIN = "usr_farhan";
const MEMBER = "usr_misbah";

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

const receipt = { name: "receipt.jpg", sizeBytes: 420_000, contentType: "image/jpeg" };

beforeEach(() => {
  resetMockFinance();
  setMockSettings({ scenario: "normal", delayMs: 0, viewerId: SUPERADMIN });
});
afterEach(() => resetMockSettings());

describe("pure finance rules", () => {
  const rows = [
    { fundId: "f1", direction: "income" as const, budgetHeadId: null, amountPoisha: 1_00_000_00, voidedAt: null },
    { fundId: "f1", direction: "expense" as const, budgetHeadId: "h1", amountPoisha: 12_345_67, voidedAt: null },
    { fundId: "f1", direction: "expense" as const, budgetHeadId: "h1", amountPoisha: 50_000_00, voidedAt: "2026-10-02T00:00:00Z" },
    { fundId: "f1", direction: "expense" as const, budgetHeadId: "h2", amountPoisha: 30_000_33, voidedAt: null },
    { fundId: "f2", direction: "expense" as const, budgetHeadId: "h3", amountPoisha: 99_00, voidedAt: null },
  ];

  it("totals integer poisha and skips voided rows", () => {
    expect(sumPoisha(rows)).toBe(1_00_000_00 + 12_345_67 + 30_000_33 + 99_00);
    expect(fundTotals("f1", rows)).toEqual({ receivedPoisha: 1_00_000_00, spentPoisha: 42_346_00, balancePoisha: 57_654_00 });
    expect(Number.isInteger(fundTotals("f1", rows).spentPoisha)).toBe(true);
  });

  it("works out remaining per budget head, negative when over", () => {
    expect(headTotals({ id: "h1", allocatedPoisha: 20_000_00 }, rows)).toEqual({ spentPoisha: 12_345_67, remainingPoisha: 7_654_33 });
    expect(headTotals({ id: "h2", allocatedPoisha: 25_000_00 }, rows)).toEqual({ spentPoisha: 30_000_33, remainingPoisha: -5_000_33 });
    expect(headTotals({ id: "none", allocatedPoisha: 5_00 }, rows)).toEqual({ spentPoisha: 0, remainingPoisha: 5_00 });
  });

  it("locks days in closed months and finds the closed-through month", () => {
    expect(monthOfDay("2026-10-31")).toBe("2026-10");
    expect(shiftMonth("2026-01", -1)).toBe("2025-12");
    expect(shiftMonth("2026-11", 2)).toBe("2027-01");
    expect(isDayLocked("2026-09-30", ["2026-09"])).toBe(true);
    expect(isDayLocked("2026-10-01", ["2026-09"])).toBe(false);
    expect(
      closedThroughOf([
        { month: "2026-08", status: "closed" },
        { month: "2026-06", status: "closed" },
        { month: "2026-07", status: "closed" },
        { month: "2026-09", status: "open" },
        { month: "2026-10", status: "closed" },
      ]),
    ).toBe("2026-08");
    expect(closedThroughOf([{ month: "2026-06", status: "open" }])).toBeNull();
  });

  it("allows only the request transitions in the plan", () => {
    expect(nextRequestStatus("pending", "approve")).toBe("approved");
    expect(nextRequestStatus("pending", "reject")).toBe("rejected");
    expect(nextRequestStatus("pending", "withdraw")).toBe("withdrawn");
    expect(nextRequestStatus("pending", "markPaid")).toBe("paid");
    expect(nextRequestStatus("approved", "markPaid")).toBe("paid");
    expect(nextRequestStatus("approved", "approve")).toBeNull();
    expect(nextRequestStatus("approved", "withdraw")).toBeNull();
    expect(nextRequestStatus("rejected", "approve")).toBeNull();
    expect(nextRequestStatus("paid", "markPaid")).toBeNull();
  });

  it("splits a salary into lines that add up exactly", () => {
    const gross = 85_000_33;
    const lines = salaryLines(gross);
    expect(lines.reduce((n, l) => n + l.amountPoisha, 0)).toBe(gross);
    expect(lines.every((l) => Number.isInteger(l.amountPoisha))).toBe(true);
  });
});

describe("finance permissions (mock)", () => {
  it("gives Superadmins the overview, funds, sheets and exports", async () => {
    const overview = await api.finance.overview();
    expect(overview.funds.length).toBe(4);
    expect(overview.months).toHaveLength(6);
    await expect(api.finance.fund("fund_lab_grant")).resolves.toMatchObject({ fund: { id: "fund_lab_grant" } });
  });

  it.each([ADMIN, MEMBER])("refuses finance records to %s", async (who) => {
    as(who);
    expect(await errorCode(api.finance.overview())).toBe("forbidden");
    expect(await errorCode(api.finance.funds())).toBe("forbidden");
    expect(await errorCode(api.finance.fund("fund_lab_grant"))).toBe("forbidden");
    expect(await errorCode(api.finance.exportFund("fund_lab_grant"))).toBe("forbidden");
    expect(await errorCode(api.finance.allRequests())).toBe("forbidden");
    expect(await errorCode(api.finance.closeMonth("2026-10"))).toBe("forbidden");
    expect(await errorCode(api.finance.approveRequest("exp_204"))).toBe("forbidden");
    expect(await errorCode(api.finance.addTransaction("fund_lab_grant", { direction: "income", occurredOn: "2026-11-10", description: "x", amountPoisha: 100 }))).toBe("forbidden");
  });

  it("shows people only their own requests and hides others' as not found", async () => {
    as(MEMBER);
    const mine = await api.finance.myRequests();
    expect(mine.length).toBeGreaterThan(0);
    expect(mine.every((r) => r.requester.id === MEMBER)).toBe(true);
    expect(await errorCode(api.finance.getRequest("exp_204"))).toBe("not_found");
    await expect(api.finance.getRequest(mine[0]!.id)).resolves.toMatchObject({ id: mine[0]!.id });
    as(SUPERADMIN);
    await expect(api.finance.getRequest("exp_204")).resolves.toMatchObject({ requester: { id: "usr_ayesha" } });
  });

  it("gives each person only their own salary", async () => {
    as(MEMBER);
    const months = await api.finance.mySalary();
    expect(months[0]?.status).toBe("pending");
    expect(months.slice(1).every((m) => m.status === "paid" && m.paidOn)).toBe(true);
    expect(months.every((m) => m.netPoisha === m.grossPoisha - m.deductionsPoisha)).toBe(true);
    const slip = await api.finance.payslip(months[1]!.id);
    expect(slip.person.id).toBe(MEMBER);
    expect(slip.lines.reduce((n, l) => n + (l.kind === "earning" ? l.amountPoisha : -l.amountPoisha), 0)).toBe(slip.netPoisha);
    as(ADMIN);
    expect(await errorCode(api.finance.payslip(months[1]!.id))).toBe("not_found");
  });

  it("returns empty lists in the empty scenario and errors in the error scenario", async () => {
    setMockSettings({ scenario: "empty" });
    await expect(api.finance.myRequests()).resolves.toEqual([]);
    await expect(api.finance.overview()).resolves.toMatchObject({ funds: [], balancePoisha: 0 });
    setMockSettings({ scenario: "error" });
    expect(await errorCode(api.finance.myRequests())).toBe("server_error");
  });
});

describe("fund sheet totals (mock)", () => {
  it("matches the sum of transactions per fund and per head", async () => {
    const { fund, transactions } = await api.finance.fund("fund_lab_grant");
    expect(fund.receivedPoisha).toBe(sumPoisha(transactions.filter((t) => t.direction === "income")));
    expect(fund.spentPoisha).toBe(sumPoisha(transactions.filter((t) => t.direction === "expense")));
    expect(fund.balancePoisha).toBe(fund.receivedPoisha - fund.spentPoisha);
    for (const head of fund.heads) {
      const spent = sumPoisha(transactions.filter((t) => t.direction === "expense" && t.budgetHeadId === head.id));
      expect(head.spentPoisha).toBe(spent);
      expect(head.remainingPoisha).toBe(head.allocatedPoisha - spent);
    }
    expect(transactions.some((t) => t.voidedAt)).toBe(true);
  });

  it("has an over-budget head in the fixtures", async () => {
    const { fund } = await api.finance.fund("fund_sol_delta");
    expect(fund.heads.some((h) => h.remainingPoisha < 0)).toBe(true);
  });

  it("sums the overview across the entity filter", async () => {
    const all = await api.finance.overview({ entity: "all" });
    const lab = await api.finance.overview({ entity: "lab" });
    const solutions = await api.finance.overview({ entity: "solutions" });
    expect(lab.funds.every((f) => f.entityId === "lab")).toBe(true);
    expect(lab.spentPoisha + solutions.spentPoisha).toBe(all.spentPoisha);
    expect(all.balancePoisha).toBe(all.receivedPoisha - all.spentPoisha);
    expect(all.months.reduce((n, m) => n + m.expensePoisha, 0)).toBe(all.spentPoisha);
  });

  it("adds, edits and voids transactions and updates the totals", async () => {
    const before = (await api.finance.fund("fund_lab_seed")).fund;
    const head = before.heads.find((h) => h.name === "Software")!;
    const added = await api.finance.addTransaction("fund_lab_seed", { direction: "expense", occurredOn: "2026-11-15", budgetHeadId: head.id, description: "Speech model API credits", amountPoisha: 12_500_50 });
    let after = (await api.finance.fund("fund_lab_seed")).fund;
    expect(after.spentPoisha - before.spentPoisha).toBe(12_500_50);
    expect(after.heads.find((h) => h.id === head.id)!.remainingPoisha).toBe(head.remainingPoisha - 12_500_50);

    await api.finance.updateTransaction(added.id, { direction: "expense", occurredOn: "2026-11-15", budgetHeadId: head.id, description: "Speech model API credits", amountPoisha: 10_000_00 });
    after = (await api.finance.fund("fund_lab_seed")).fund;
    expect(after.spentPoisha - before.spentPoisha).toBe(10_000_00);

    const voided = await api.finance.voidTransaction(added.id, "Entered in the wrong fund");
    expect(voided.voidedAt).not.toBeNull();
    after = (await api.finance.fund("fund_lab_seed")).fund;
    expect(after.spentPoisha).toBe(before.spentPoisha);
    expect(await errorCode(api.finance.voidTransaction(added.id, "again"))).toBe("conflict");
  });

  it("refuses an expense without a head from that fund", async () => {
    expect(await errorCode(api.finance.addTransaction("fund_lab_seed", { direction: "expense", occurredOn: "2026-11-15", budgetHeadId: "head_lab_grant_travel", description: "x", amountPoisha: 100 }))).toBe("invalid_input");
  });

  it("exports the sheet as CSV with totals that match", async () => {
    const { csv, fileName } = await api.finance.exportFund("fund_sol_delta");
    const sheet = await api.finance.fund("fund_sol_delta");
    expect(fileName).toMatch(/^client-payment-delta-clinic-portal-\d{4}-\d{2}-\d{2}\.csv$/);
    expect(csv).toBe(fundCsv(sheet));
    const lines = csv.trim().split("\r\n");
    expect(lines[0]).toContain("Amount (BDT)");
    expect(lines).toHaveLength(1 + sheet.transactions.length + 3);
    expect(lines.at(-1)).toContain(`Balance,,,,,${(sheet.fund.balancePoisha / 100).toFixed(2)}`);
    // Expense rows carry the sheet's Expense ID and category.
    const expense = lines.find((l) => l.startsWith("EXP-DLT-"));
    expect(expense).toBeDefined();
  });
});

describe("closed months (mock)", () => {
  it("rejects adding, editing and voiding in a closed month", async () => {
    const { transactions, fund } = await api.finance.fund("fund_lab_grant");
    const head = fund.heads[0]!;
    expect(await errorCode(api.finance.addTransaction(fund.id, { direction: "expense", occurredOn: "2026-09-10", budgetHeadId: head.id, description: "Late bill", amountPoisha: 500_00 }))).toBe("conflict");
    const september = transactions.find((t) => t.occurredOn.startsWith("2026-09") && !t.voidedAt)!;
    expect(await errorCode(api.finance.updateTransaction(september.id, { direction: september.direction, occurredOn: september.occurredOn, budgetHeadId: september.budgetHeadId, description: "Changed", amountPoisha: 1 }))).toBe("conflict");
    expect(await errorCode(api.finance.voidTransaction(september.id, "Wrong"))).toBe("conflict");
    // Moving an open-month row into a closed month is refused too.
    const october = transactions.find((t) => t.occurredOn.startsWith("2026-10") && !t.voidedAt)!;
    expect(await errorCode(api.finance.updateTransaction(october.id, { direction: october.direction, occurredOn: "2026-09-29", budgetHeadId: october.budgetHeadId, description: october.description, amountPoisha: october.amountPoisha }))).toBe("conflict");
  });

  it("closes October, then refuses changes in it until reopened with a reason", async () => {
    const { fund, transactions } = await api.finance.fund("fund_lab_grant");
    const october = transactions.find((t) => t.occurredOn.startsWith("2026-10") && !t.voidedAt)!;
    const closed = await api.finance.closeMonth("2026-10");
    expect(closed.status).toBe("closed");
    expect((await api.finance.overview()).closedThrough).toBe("2026-10");
    expect(await errorCode(api.finance.voidTransaction(october.id, "Wrong"))).toBe("conflict");
    expect(await errorCode(api.finance.addTransaction(fund.id, { direction: "income", occurredOn: "2026-10-20", description: "Late grant", amountPoisha: 100 }))).toBe("conflict");

    expect(await errorCode(api.finance.reopenMonth("2026-10", "  "))).toBe("invalid_input");
    const reopened = await api.finance.reopenMonth("2026-10", "Fix a wrong budget head");
    expect(reopened).toMatchObject({ status: "open", reopenReason: "Fix a wrong budget head" });
    await expect(api.finance.voidTransaction(october.id, "Wrong")).resolves.toMatchObject({ voidReason: "Wrong" });
  });

  it("closes months in order and never the current one", async () => {
    expect(await errorCode(api.finance.closeMonth("2026-11"))).toBe("conflict");
    expect(await errorCode(api.finance.closeMonth("2026-09"))).toBe("conflict");
    await api.finance.reopenMonth("2026-08", "Recheck receipts");
    expect(await errorCode(api.finance.closeMonth("2026-10"))).toBe("conflict");
    expect((await api.finance.overview()).closedThrough).toBe("2026-07");
  });
});

describe("expense requests (mock)", () => {
  const input = { purpose: "Bus fares to the client site", amountPoisha: 1_250_50, expenseDate: "2026-11-16", category: "transportation" as const, projectId: "prj_scriptor", receipt };

  it("runs submit, approve and mark paid, and records the expense in the fund", async () => {
    as(MEMBER);
    const submitted = await api.finance.submitRequest(input);
    expect(submitted).toMatchObject({ status: "pending", reference: "EXP-0206", entityId: "solutions", requester: { id: MEMBER }, category: "transportation", suggestedHead: "Travel", projectOther: null });
    expect((await api.finance.myRequests())[0]?.id).toBe(submitted.id);

    as(SUPERADMIN);
    const pendingFirst = await api.finance.allRequests();
    const statuses = pendingFirst.map((r) => r.status);
    expect(statuses.indexOf("approved")).toBeGreaterThan(statuses.lastIndexOf("pending"));
    const approved = await api.finance.approveRequest(submitted.id);
    expect(approved).toMatchObject({ status: "approved", decidedBy: { id: SUPERADMIN } });
    expect(await errorCode(api.finance.approveRequest(submitted.id))).toBe("conflict");

    const before = (await api.finance.fund("fund_sol_operating")).fund;
    expect(await errorCode(api.finance.markPaid(submitted.id, { fundId: "fund_sol_operating", budgetHeadId: "head_lab_grant_travel" }))).toBe("invalid_input");
    const paid = await api.finance.markPaid(submitted.id, { fundId: "fund_sol_operating", budgetHeadId: "head_sol_operating_travel" });
    expect(paid).toMatchObject({ status: "paid", paidFrom: { fundId: "fund_sol_operating", budgetHeadName: "Travel" } });
    const after = await api.finance.fund("fund_sol_operating");
    expect(after.fund.spentPoisha - before.spentPoisha).toBe(1_250_50);
    expect(after.transactions.find((t) => t.id === paid.transactionId)).toMatchObject({ expenseRequestId: submitted.id, amountPoisha: 1_250_50 });

    as(MEMBER);
    await expect(api.finance.getRequest(submitted.id)).resolves.toMatchObject({ status: "paid" });
  });

  it("rejects with a reason only", async () => {
    expect(await errorCode(api.finance.rejectRequest("exp_204", " "))).toBe("invalid_input");
    await expect(api.finance.rejectRequest("exp_204", "Use the lab supplier contract")).resolves.toMatchObject({ status: "rejected", rejectionReason: "Use the lab supplier contract" });
    expect(await errorCode(api.finance.markPaid("exp_204", { fundId: "fund_lab_grant", budgetHeadId: "head_lab_grant_equipment" }))).toBe("conflict");
  });

  it("does not let a Superadmin approve their own request", async () => {
    const own = await api.finance.submitRequest({ ...input, projectId: null, projectOther: "Team lunch" });
    expect(await errorCode(api.finance.approveRequest(own.id))).toBe("forbidden");
  });

  it("validates the request form on the server", async () => {
    as(MEMBER);
    expect(await errorCode(api.finance.submitRequest({ ...input, purpose: "" }))).toBe("invalid_input");
    expect(await errorCode(api.finance.submitRequest({ ...input, amountPoisha: 0 }))).toBe("invalid_input");
    // A day in the future (fixed far ahead so the test does not expire with the calendar).
    expect(await errorCode(api.finance.submitRequest({ ...input, expenseDate: "2099-12-01" }))).toBe("invalid_input");
    expect(await errorCode(api.finance.submitRequest({ ...input, projectId: "prj_monsoon" }))).toBe("invalid_input");
    expect(await errorCode(api.finance.submitRequest({ ...input, receipt: { name: "", sizeBytes: 0, contentType: "" } }))).toBe("invalid_input");
  });

  it("needs a category, and a project or Other with a note", async () => {
    as(MEMBER);
    // @ts-expect-error a missing category is what the server must refuse
    expect(await errorCode(api.finance.submitRequest({ ...input, category: undefined }))).toBe("invalid_input");
    expect(await errorCode(api.finance.submitRequest({ ...input, projectId: null }))).toBe("invalid_input");
    expect(await errorCode(api.finance.submitRequest({ ...input, projectId: null, projectOther: "   " }))).toBe("invalid_input");
    expect(await errorCode(api.finance.submitRequest({ ...input, projectOther: "Office internet" }))).toBe("invalid_input");
    const other = await api.finance.submitRequest({ ...input, projectId: null, projectOther: "  Office internet bill  ", category: "other" });
    expect(other).toMatchObject({ project: null, projectOther: "Office internet bill", category: "other", suggestedHead: null });
  });

  it("pays a pending request right away, approving it in the same step", async () => {
    const before = (await api.finance.fund("fund_lab_grant")).fund;
    const paid = await api.finance.markPaid("exp_201", { fundId: "fund_lab_grant", budgetHeadId: "head_lab_grant_travel" });
    expect(paid).toMatchObject({ status: "paid", decidedBy: { id: SUPERADMIN }, paidFrom: { fundId: "fund_lab_grant", budgetHeadName: "Travel" } });
    expect((await api.finance.fund("fund_lab_grant")).fund.spentPoisha - before.spentPoisha).toBe(paid.amountPoisha);
    expect(await errorCode(api.finance.markPaid("exp_201", { fundId: "fund_lab_grant", budgetHeadId: "head_lab_grant_travel" }))).toBe("conflict");
  });

  it("never lets a Superadmin pay their own pending request", async () => {
    const own = await api.finance.submitRequest(input);
    expect(await errorCode(api.finance.markPaid(own.id, { fundId: "fund_sol_operating", budgetHeadId: "head_sol_operating_travel" }))).toBe("forbidden");
    await expect(api.finance.getRequest(own.id)).resolves.toMatchObject({ status: "pending" });
  });
  it("lets the requester withdraw a pending request and undo it", async () => {
    as(MEMBER);
    const pending = (await api.finance.myRequests()).find((r) => r.status === "pending")!;
    const approved = (await api.finance.myRequests()).find((r) => r.status === "approved")!;
    expect(await errorCode(api.finance.withdrawRequest(approved.id))).toBe("conflict");
    await api.finance.withdrawRequest(pending.id);
    expect((await api.finance.myRequests()).some((r) => r.id === pending.id)).toBe(false);
    await api.finance.restoreRequest(pending.id);
    expect((await api.finance.myRequests()).some((r) => r.id === pending.id)).toBe(true);
    as(ADMIN);
    expect(await errorCode(api.finance.withdrawRequest(pending.id))).toBe("not_found");
  });

  it("filters all requests by status, entity and project", async () => {
    const pending = await api.finance.allRequests({ status: "pending" });
    expect(pending.length).toBe(5);
    expect((await api.finance.allRequests({ entity: "lab" })).every((r) => r.entityId === "lab")).toBe(true);
    expect((await api.finance.allRequests({ projectId: "prj_ledger" })).every((r) => r.project?.id === "prj_ledger")).toBe(true);
  });

  it("offers members only their own projects", async () => {
    as(MEMBER);
    const options = await api.finance.requestFormOptions();
    expect(options.projects.map((p) => p.id).sort()).toEqual(["prj_ledger", "prj_scriptor"]);
    as(ADMIN);
    expect((await api.finance.requestFormOptions()).projects.length).toBe(4);
  });
});

describe("expense accounts (mock)", () => {
  it("keeps total, paid and due per project, from approved and paid requests only", async () => {
    as(MEMBER);
    const account = await api.finance.myAccount();
    // Misbah: EXP-0176 paid 1,850 and EXP-0198 approved 3,200 on Scriptor; rejected and pending ones do not count.
    expect(account).toMatchObject({ totalPoisha: 5_050_00, paidPoisha: 1_850_00, duePoisha: 3_200_00 });
    expect(account.rows).toEqual([expect.objectContaining({ project: { id: "prj_scriptor", name: "Scriptor" }, totalPoisha: 5_050_00, paidPoisha: 1_850_00, duePoisha: 3_200_00, requests: 2 })]);
  });

  it("moves an approved amount from due to paid when it is paid", async () => {
    as(SUPERADMIN);
    await api.finance.approveRequest("exp_204");
    as("usr_ayesha");
    const approved = await api.finance.myAccount();
    const monsoonBefore = approved.rows.find((r) => r.project?.id === "prj_monsoon")!;
    expect(monsoonBefore.duePoisha).toBe(12_500_00);
    as(SUPERADMIN);
    await api.finance.markPaid("exp_204", { fundId: "fund_lab_grant", budgetHeadId: "head_lab_grant_equipment" });
    as("usr_ayesha");
    const monsoonAfter = (await api.finance.myAccount()).rows.find((r) => r.project?.id === "prj_monsoon")!;
    expect(monsoonAfter).toMatchObject({ duePoisha: 0, paidPoisha: monsoonBefore.paidPoisha + 12_500_00, totalPoisha: monsoonBefore.totalPoisha });
  });

  it("lists every member by project for Superadmins only, Other last", async () => {
    as(MEMBER);
    expect(await errorCode(api.finance.allAccounts())).toBe("forbidden");
    as(ADMIN);
    expect(await errorCode(api.finance.allAccounts())).toBe("forbidden");
    as(SUPERADMIN);
    const all = await api.finance.allAccounts();
    const names = all.rows.map((r) => r.project?.name ?? "Other");
    expect(names.at(-1)).toBe("Other");
    expect(names.slice(0, -1)).toEqual([...names.slice(0, -1)].sort((a, b) => a.localeCompare(b)));
    expect(all.totalPoisha).toBe(all.rows.reduce((n, r) => n + r.totalPoisha, 0));
    expect(all.duePoisha + all.paidPoisha).toBe(all.totalPoisha);
    const other = await api.finance.allAccounts({ projectId: "other" });
    expect(other.rows).toEqual([expect.objectContaining({ project: null, person: expect.objectContaining({ id: "usr_rafi" }), duePoisha: 1_500_00 })]);
  });
});

describe("spending by project (mock)", () => {
  it("splits every counted expense into a project and a sheet category", async () => {
    as(SUPERADMIN);
    const overview = await api.finance.overview();
    const sum = overview.byProject.reduce((n, p) => n + p.totalPoisha, 0);
    expect(sum).toBe(overview.spentPoisha);
    for (const p of overview.byProject) expect(Object.values(p.byCategory).reduce((n, v) => n + v, 0)).toBe(p.totalPoisha);
    expect(overview.byProject.at(-1)?.project).toBeNull();
  });
});

describe("funds as grant sheets (mock)", () => {
  const body = {
    name: "HealthTech remote patient monitoring",
    type: "grant" as const,
    source: "National Institutes of Health",
    entityId: "lab" as const,
    totalPoisha: 2_25_000_00,
    startsOn: "2026-02-01",
    endsOn: "2027-01-31",
    code: "ht",
    projectId: "prj_monsoon",
    piUserId: "usr_monir",
    assistantIds: ["usr_nadia", "usr_ayesha"],
    awardId: "NIH-R01-HT-2026",
  };

  it("creates a grant with the sheet categories and numbers its expenses", async () => {
    as(MEMBER);
    expect(await errorCode(api.finance.createFund(body))).toBe("forbidden");
    as(SUPERADMIN);
    const fund = await api.finance.createFund(body);
    expect(fund).toMatchObject({ code: "HT", pi: { id: "usr_monir" }, project: { id: "prj_monsoon" } });
    expect(fund.heads.map((h) => h.name)).toEqual(["RA salary", "Equipment", "Data collection", "Transportation", "Others"]);
    expect(await errorCode(api.finance.createFund(body))).toBe("conflict");
    const head = fund.heads[2]!;
    const first = await api.finance.addTransaction(fund.id, { direction: "expense", occurredOn: "2026-11-10", budgetHeadId: head.id, description: "Survey", amountPoisha: 100_00, receiptRef: "RCP-1" });
    const second = await api.finance.addTransaction(fund.id, { direction: "expense", occurredOn: "2026-11-10", budgetHeadId: head.id, description: "Survey 2", amountPoisha: 100_00 });
    expect([first.expenseNo, first.receiptRef, second.expenseNo]).toEqual(["EXP-HT-001", "RCP-1", "EXP-HT-002"]);
  });

  it("numbers seeded expenses from the fund code and changes details", async () => {
    const { transactions, fund } = await api.finance.fund("fund_lab_grant");
    expect(transactions.filter((t) => t.direction === "expense").every((t) => t.expenseNo?.startsWith("EXP-LAB-"))).toBe(true);
    expect(fund).toMatchObject({ code: "LAB", pi: { id: "usr_monir" }, awardId: "ICT-INNOV-2026-014" });
    const updated = await api.finance.updateFund(fund.id, { ...body, code: "LAB", heads: [{ name: "Others", allocatedPoisha: 10_000_00 }] });
    expect(updated.heads.some((h) => h.name === "Others" && h.allocatedPoisha === 10_000_00)).toBe(true);
    expect(updated.name).toBe(body.name);
  });
});
