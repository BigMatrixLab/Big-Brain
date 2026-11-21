import { schema } from "@big-brain/db";
import type { FinanceTransaction, Fund, FundSheet } from "@big-brain/types";
import { eq } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { seed as financeSeed } from "../src/modules/finance/seed";
import { seed as projectsSeed } from "../src/modules/projects/seed";
import { clock } from "../src/modules/finance/rules";
import { call, db, json, seedModule, seedPeople } from "./helpers";

// Finance v2 funds (docs/01-product/finance-v2-plan.md): create and edit funds, categories,
// the expense register fields and the sheet summary, in integer poisha. Clock: Wed 18 Nov 2026.

const TANVIR = "usr_tanvir"; // Superadmin
const FARHAN = "usr_farhan"; // Admin
const MISBAH = "usr_misbah"; // Member, not on any fund
const NADIA = "usr_nadia"; // Member, an RA on the HealthTech grant
const HT = "fund_lab_healthtech";

const fundBody = {
  name: "Air quality sensing pilot",
  code: "aq",
  tags: ["lab_grant"],
  entityId: "lab",
  type: "grant",
  source: "Bangladesh Climate Fund",
  totalPoisha: 1_00_000_00,
  startsOn: "2026-11-01",
  endsOn: "2027-10-31",
  status: "active",
  piUserId: "usr_tahmina",
  raIds: ["usr_nadia"],
  awardId: "BCF-2026-07",
};

async function status(method: string, path: string, as?: string, body?: unknown): Promise<number> {
  return (await call(method, path, { ...(as ? { as } : {}), body })).status;
}

async function actions(): Promise<string[]> {
  return (await db().select({ action: schema.auditLog.action }).from(schema.auditLog).all()).map((r) => r.action);
}

beforeAll(async () => {
  clock.now = () => Date.parse("2026-11-18T04:30:00Z");
  await seedPeople();
  await seedModule(projectsSeed);
  await seedModule(financeSeed);
});

describe("HealthTech sheet", () => {
  it("returns the header, the computed block and the category shares in integer poisha", async () => {
    const sheet = await json<FundSheet>("GET", `/api/v1/funds/${HT}`, { as: TANVIR });
    expect(sheet.fund).toMatchObject({ name: "HealthTech - Remote Patient Monitoring", code: "HT", tags: ["lab_grant"], awardId: "NIH-R01-HT-2026", status: "active", effectiveStatus: "active", startsOn: "2026-02-01", endsOn: "2027-01-31" });
    expect(sheet.fund.pi?.id).toBe("usr_tahmina");
    expect(sheet.fund.ras.map((r) => r.id)).toEqual([NADIA, "usr_ayesha"]);
    expect(sheet.summary).toMatchObject({ awardPoisha: 2_25_000_00, spentPoisha: 35_840_00, remainingPoisha: 1_89_160_00, utilisationBasisPoints: 1593, pendingPoisha: 1_670_00, plannedPoisha: 0 });
    expect(sheet.summary.categories.map((c) => [c.name, c.spentPoisha, c.shareBasisPoints])).toEqual([
      ["RA salary", 15_200_00, 4241],
      ["Equipment", 14_600_00, 4074],
      ["Data collection", 4_650_00, 1297],
      ["Transportation", 640_00, 179],
      ["Others", 750_00, 209],
    ]);
    const expenses = sheet.transactions.filter((t) => t.direction === "expense");
    expect(expenses).toHaveLength(12);
    const first = expenses.find((t) => t.expenseNo === "EXP-HT-001");
    expect(first).toMatchObject({ receiptRef: "RCP-2001", status: "approved", payee: { id: NADIA }, counterparty: "Nadia Karim", budgetHeadName: "RA salary" });
    expect(expenses.find((t) => t.expenseNo === "EXP-HT-011")).toMatchObject({ status: "pending", counterparty: "United Airlines" });
    // Spent matches SQL over approved, not voided rows.
    const rows = await db().select().from(schema.transactions).where(eq(schema.transactions.fundId, HT)).all();
    expect(sheet.fund.spentPoisha).toBe(rows.filter((r) => r.direction === "expense" && r.status === "approved" && !r.voidedAt).reduce((n, r) => n + r.amountPoisha, 0));
  });

  it("tags the older demo funds and gives them codes and numbered expenses", async () => {
    const funds = await json<Fund[]>("GET", "/api/v1/funds", { as: TANVIR });
    expect(Object.fromEntries(funds.map((f) => [f.id, f.code]))).toEqual({ fund_sol_operating: "SOLOPS", fund_sol_delta: "DELTA", fund_lab_grant: "LRG", fund_lab_seed: "SEED", [HT]: "HT" });
    expect(funds.find((f) => f.id === "fund_sol_operating")?.tags).toEqual(["company_fund"]);
    const sheet = await json<FundSheet>("GET", "/api/v1/funds/fund_sol_operating", { as: TANVIR });
    expect(sheet.transactions.filter((t) => t.direction === "expense").every((t) => t.expenseNo?.startsWith("EXP-SOLOPS-"))).toBe(true);
  });
});

describe("create and edit funds", () => {
  let fund: Fund;

  it("creates a Lab grant with the sheet's five categories, history and audit", async () => {
    const res = await call("POST", "/api/v1/funds", { as: TANVIR, body: fundBody });
    expect(res.status).toBe(201);
    fund = (await res.json()) as Fund;
    expect(fund).toMatchObject({ code: "AQ", tags: ["lab_grant"], pi: { id: "usr_tahmina" }, awardId: "BCF-2026-07", totalPoisha: 1_00_000_00 });
    expect(fund.heads.map((h) => [h.name, h.allocatedPoisha])).toEqual([
      ["RA salary", null],
      ["Equipment", null],
      ["Data collection", null],
      ["Transportation", null],
      ["Others", null],
    ]);
    const history = await db().select().from(schema.fundHistory).where(eq(schema.fundHistory.fundId, fund.id)).all();
    expect(history.map((h) => h.action)).toEqual(["created"]);
    expect(await actions()).toContain("finance.fund_created");
  });

  it("refuses a taken code, a bad code and an end before the start", async () => {
    expect(await status("POST", "/api/v1/funds", TANVIR, { ...fundBody, code: "HT" })).toBe(409);
    expect(await status("POST", "/api/v1/funds", TANVIR, { ...fundBody, code: "1X" })).toBe(400);
    expect(await status("POST", "/api/v1/funds", TANVIR, { ...fundBody, code: "ZZ", endsOn: "2026-10-01" })).toBe(400);
    expect(await status("POST", "/api/v1/funds", TANVIR, { ...fundBody, code: "ZZ", raIds: ["usr_jamal"] })).toBe(400);
  });

  it("numbers expenses per fund, generates receipt references and counts approved only", async () => {
    const head = fund.heads[1];
    if (!head) throw new Error("category missing");
    const base = { direction: "expense", budgetHeadId: head.id, occurredOn: "2026-11-10", description: "PM2.5 sensors", counterparty: "Rupsha Electronics" };
    const first = await json<FinanceTransaction>("POST", `/api/v1/funds/${fund.id}/transactions`, { as: TANVIR, body: { ...base, amountPoisha: 25_000_00, receipt: { name: "bill.pdf", sizeBytes: 9, contentType: "application/pdf" } } });
    const second = await json<FinanceTransaction>("POST", `/api/v1/funds/${fund.id}/transactions`, { as: TANVIR, body: { ...base, amountPoisha: 4_000_50, status: "pending", receiptRef: "Paper 17" } });
    const planned = await json<FinanceTransaction>("POST", `/api/v1/funds/${fund.id}/transactions`, { as: TANVIR, body: { ...base, occurredOn: "2027-02-01", amountPoisha: 7_000_00, status: "planned", payeeUserId: NADIA, counterparty: null } });
    expect([first.expenseNo, second.expenseNo, planned.expenseNo]).toEqual(["EXP-AQ-001", "EXP-AQ-002", "EXP-AQ-003"]);
    // Seed references stop at RCP-2012.
    expect(first.receiptRef).toBe("RCP-2013");
    expect(second.receiptRef).toBe("Paper 17");
    expect(planned).toMatchObject({ status: "planned", receiptRef: null, payee: { id: NADIA }, counterparty: "Nadia Karim" });
    // A future date needs the planned status.
    expect(await status("POST", `/api/v1/funds/${fund.id}/transactions`, TANVIR, { ...base, occurredOn: "2027-02-01", amountPoisha: 100 })).toBe(400);

    let sheet = await json<FundSheet>("GET", `/api/v1/funds/${fund.id}`, { as: TANVIR });
    expect(sheet.summary).toMatchObject({ spentPoisha: 25_000_00, pendingPoisha: 4_000_50, plannedPoisha: 7_000_00, remainingPoisha: 75_000_00, utilisationBasisPoints: 2500 });
    expect(sheet.summary.categories.find((c) => c.id === head.id)?.shareBasisPoints).toBe(10_000);

    // Approving the pending row moves it into spent; its number stays.
    const approved = await json<FinanceTransaction>("PATCH", `/api/v1/transactions/${second.id}`, { as: TANVIR, body: { ...base, amountPoisha: 4_000_50, status: "approved" } });
    expect(approved).toMatchObject({ expenseNo: "EXP-AQ-002", status: "approved", receiptRef: "Paper 17" });
    sheet = await json<FundSheet>("GET", `/api/v1/funds/${fund.id}`, { as: TANVIR });
    expect(sheet.summary.spentPoisha).toBe(29_000_50);
    expect(sheet.summary.utilisationBasisPoints).toBe(2900);
    const voided = await json<FinanceTransaction>("POST", `/api/v1/transactions/${first.id}/void`, { as: TANVIR, body: { reason: "Entered twice" } });
    expect(voided.status).toBe("void");
    sheet = await json<FundSheet>("GET", `/api/v1/funds/${fund.id}`, { as: TANVIR });
    expect(sheet.summary.spentPoisha).toBe(4_000_50);
  });

  it("edits the header, replaces tags and RAs, and numbers old expenses when a code changes", async () => {
    const edited = await json<Fund>("PATCH", `/api/v1/funds/${fund.id}`, {
      as: TANVIR,
      body: { ...fundBody, code: "AQP", tags: ["lab_grant", "company_fund"], raIds: ["usr_ayesha", NADIA], piUserId: null, piName: "Dr Outside Partner", totalPoisha: 1_20_000_00, status: "closed" },
    });
    expect(edited).toMatchObject({ code: "AQP", tags: ["company_fund", "lab_grant"], pi: null, piName: "Dr Outside Partner", status: "closed", effectiveStatus: "closed", totalPoisha: 1_20_000_00 });
    expect(edited.ras.map((r) => r.id)).toEqual(["usr_ayesha", NADIA]);
    // A new expense numbers with the new code.
    const head = edited.heads[0];
    if (!head) throw new Error("category missing");
    const next = await json<FinanceTransaction>("POST", `/api/v1/funds/${fund.id}/transactions`, { as: TANVIR, body: { direction: "expense", budgetHeadId: head.id, occurredOn: "2026-11-12", description: "RA stipend", amountPoisha: 3_800_00, payeeUserId: NADIA } });
    expect(next.expenseNo).toBe("EXP-AQP-001");
    const history = await db().select().from(schema.fundHistory).where(eq(schema.fundHistory.fundId, fund.id)).all();
    expect(history.map((h) => h.action).sort()).toEqual(["created", "edited"]);
    expect(await actions()).toContain("finance.fund_edited");
  });

  it("gives a fund without a code its first numbers when a code is set", async () => {
    await db().update(schema.funds).set({ code: null }).where(eq(schema.funds.id, "fund_lab_seed"));
    await db().update(schema.transactions).set({ expenseNo: null }).where(eq(schema.transactions.fundId, "fund_lab_seed"));
    const before = await json<FundSheet>("GET", "/api/v1/funds/fund_lab_seed", { as: TANVIR });
    const body = { name: before.fund.name, code: "LS", tags: ["company_fund"], entityId: "lab", type: "investment", source: before.fund.source, totalPoisha: before.fund.totalPoisha, startsOn: before.fund.startsOn, endsOn: before.fund.endsOn, status: "active" };
    await json<Fund>("PATCH", "/api/v1/funds/fund_lab_seed", { as: TANVIR, body });
    const after = await json<FundSheet>("GET", "/api/v1/funds/fund_lab_seed", { as: TANVIR });
    const expenses = after.transactions.filter((t) => t.direction === "expense").sort((a, b) => a.occurredOn.localeCompare(b.occurredOn) || a.createdAt.localeCompare(b.createdAt));
    expect(expenses.map((t) => t.expenseNo)).toEqual(expenses.map((_, i) => `EXP-LS-${String(i + 1).padStart(3, "0")}`));
  });
});

describe("categories", () => {
  it("adds, renames and soft-removes a category with history and audit", async () => {
    let fund = await json<Fund>("POST", `/api/v1/funds/${HT}/categories`, { as: TANVIR, body: { name: "Publication fees", allocatedPoisha: 10_000_00 }, status: 201 });
    const added = fund.heads.find((h) => h.name === "Publication fees");
    if (!added) throw new Error("category missing");
    expect(added).toMatchObject({ allocatedPoisha: 10_000_00, remainingPoisha: 10_000_00 });
    expect(await status("POST", `/api/v1/funds/${HT}/categories`, TANVIR, { name: "equipment" })).toBe(409);
    fund = await json<Fund>("PATCH", `/api/v1/funds/${HT}/categories/${added.id}`, { as: TANVIR, body: { name: "Open access fees", allocatedPoisha: null } });
    expect(fund.heads.find((h) => h.id === added.id)).toMatchObject({ name: "Open access fees", allocatedPoisha: null, remainingPoisha: null });
    fund = await json<Fund>("DELETE", `/api/v1/funds/${HT}/categories/${added.id}`, { as: TANVIR });
    expect(fund.heads.some((h) => h.id === added.id)).toBe(false);
    const row = await db().select().from(schema.budgetHeads).where(eq(schema.budgetHeads.id, added.id)).get();
    expect(row?.deletedAt).not.toBeNull();
    const history = await db().select().from(schema.budgetHeadHistory).where(eq(schema.budgetHeadHistory.budgetHeadId, added.id)).all();
    expect(history.map((h) => h.action).sort()).toEqual(["created", "edited", "removed"]);
    expect(await actions()).toContain("finance.category_changed");
    // A removed category takes no new expenses.
    expect(await status("POST", `/api/v1/funds/${HT}/transactions`, TANVIR, { direction: "expense", budgetHeadId: added.id, occurredOn: "2026-11-10", description: "x", amountPoisha: 100 })).toBe(400);
  });
});

describe("permissions", () => {
  const endpoints: [string, string, unknown?][] = [
    ["POST", "/api/v1/funds", { ...fundBody, code: "PX" }],
    ["PATCH", `/api/v1/funds/${HT}`, { ...fundBody, code: "HT" }],
    ["POST", `/api/v1/funds/${HT}/categories`, { name: "Extra" }],
    ["PATCH", `/api/v1/funds/${HT}/categories/head_healthtech_others`, { name: "Other costs" }],
    ["DELETE", `/api/v1/funds/${HT}/categories/head_healthtech_others`],
    ["GET", `/api/v1/funds/${HT}`],
  ];

  it.each([
    ["an Admin", FARHAN],
    ["a Member", MISBAH],
    ["an RA on the fund", NADIA],
  ])("refuses every fund endpoint to %s", async (_label, who) => {
    for (const [method, path, body] of endpoints) expect(await status(method, path, who, body)).toBe(403);
  });

  it("needs a session", async () => {
    for (const [method, path, body] of endpoints) expect(await status(method, path, undefined, body)).toBe(401);
  });

  it("lets a second Superadmin edit", async () => {
    expect(await status("PATCH", `/api/v1/funds/${HT}/categories/head_healthtech_others`, "usr_monir", { name: "Others" })).toBe(200);
  });
});
