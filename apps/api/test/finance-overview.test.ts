import { schema } from "@big-brain/db";
import type { FinanceOverview } from "@big-brain/types";
import { eq } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { seed as financeSeed } from "../src/modules/finance/seed";
import { seed as projectsSeed } from "../src/modules/projects/seed";
import { clock } from "../src/modules/finance/rules";
import { call, db, json, seedModule, seedPeople } from "./helpers";

// Finance v2 phase 2 (docs/01-product/finance-v2-plan.md, section 3): the overview as the owner's
// portfolio sheet. Key figures, master table and category breakdown in integer poisha and basis points.
// Clock: Wed 18 Nov 2026 in Dhaka.

const TANVIR = "usr_tanvir"; // Superadmin
const MONIR = "usr_monir"; // Superadmin
const FARHAN = "usr_farhan"; // Admin
const MISBAH = "usr_misbah"; // Member, not on any fund
const NADIA = "usr_nadia"; // Member, an RA on the HealthTech grant
const HT = "fund_lab_healthtech";

const overview = (query = "", as = TANVIR) => json<FinanceOverview>("GET", `/api/v1/finance/overview${query}`, { as });

beforeAll(async () => {
  clock.now = () => Date.parse("2026-11-18T04:30:00Z");
  await seedPeople();
  await seedModule(projectsSeed);
  await seedModule(financeSeed);
});

describe("permissions", () => {
  it("lets Superadmins read the portfolio and refuses everyone else", async () => {
    await expect(overview("", MONIR)).resolves.toMatchObject({ tag: "all", status: "all" });
    for (const as of [FARHAN, MISBAH, NADIA]) expect((await call("GET", "/api/v1/finance/overview", { as })).status).toBe(403);
    expect((await call("GET", "/api/v1/finance/overview")).status).toBe(401);
  });

  it("rejects unknown filters", async () => {
    expect((await call("GET", "/api/v1/finance/overview?tag=grant", { as: TANVIR })).status).toBe(400);
    expect((await call("GET", "/api/v1/finance/overview?status=open", { as: TANVIR })).status).toBe(400);
  });

  it("audits the read with the filters", async () => {
    await overview("?tag=lab_grant&status=active");
    const rows = await db().select().from(schema.auditLog).where(eq(schema.auditLog.action, "finance.record_viewed")).all();
    expect(rows.some((r) => r.details === "Viewed the finance overview (all, lab_grant, active).")).toBe(true);
  });
});

describe("key figures and portfolio", () => {
  it("sums awards, approved spending and burn rate in integer poisha", async () => {
    const o = await overview();
    const k = o.keyFigures;
    expect(k).toMatchObject({ totalAwardPoisha: 1_50_25_000_00, totalSpentPoisha: 88_74_300_50, remainingPoisha: 61_50_699_50, burnRateBasisPoints: 5906, activeProjects: 5 });
    expect(k.totalAwardPoisha).toBe(o.funds.reduce((n, f) => n + f.totalPoisha, 0));
    expect(k.totalSpentPoisha).toBe(o.funds.reduce((n, f) => n + f.spentPoisha, 0));
    for (const v of Object.values(k)) expect(Number.isSafeInteger(v)).toBe(true);
  });

  it("counts pending expense rows and pending requests as items awaiting review", async () => {
    const k = (await overview()).keyFigures;
    // HealthTech has two pending rows (EXP-HT-011 and 012); four requests wait for a decision.
    expect(k).toMatchObject({ pendingExpenses: 2, pendingExpensesPoisha: 1_670_00, pendingRequests: 4, pendingApprovals: 6 });
  });

  it("gives one row per fund with PI, RAs, duration, totals and % burned, and a total row", async () => {
    const o = await overview();
    expect(o.portfolio.rows.map((r) => r.fundId)).toEqual(o.funds.map((f) => f.id));
    const ht = o.portfolio.rows.find((r) => r.fundId === HT);
    expect(ht).toMatchObject({ code: "HT", tags: ["lab_grant"], status: "active", startsOn: "2026-02-01", endsOn: "2027-01-31", awardPoisha: 2_25_000_00, spentPoisha: 35_840_00, pendingPoisha: 1_670_00, remainingPoisha: 1_89_160_00, burnedBasisPoints: 1593 });
    expect(ht?.pi?.id).toBe("usr_tahmina");
    expect(ht?.ras.map((r) => r.id)).toEqual([NADIA, "usr_ayesha"]);
    expect(o.portfolio.total).toEqual({ awardPoisha: 1_50_25_000_00, spentPoisha: 88_74_300_50, pendingPoisha: 1_670_00, remainingPoisha: 61_50_699_50, burnedBasisPoints: 5906 });
  });
});

describe("category breakdown", () => {
  it("lists the sheet's five categories first, one column per fund, with shares of total", async () => {
    const c = (await overview()).categories;
    expect(c.funds.map((f) => f.id)).toEqual(["fund_lab_grant", "fund_lab_seed", "fund_sol_delta", "fund_sol_operating", HT]);
    expect(c.rows.slice(0, 5).map((r) => r.name)).toEqual(["RA salary", "Equipment", "Data collection", "Transportation", "Others"]);
    const col = c.funds.findIndex((f) => f.id === HT);
    expect(c.rows.slice(0, 5).map((r) => r.byFund[col])).toEqual([15_200_00, 14_600_00, 4_650_00, 640_00, 750_00]);
    expect(c.totalsByFund[col]).toBe(35_840_00);
    expect(c.totalPoisha).toBe(88_74_300_50);
    expect(c.rows.find((r) => r.name === "Salary")).toMatchObject({ totalPoisha: 42_45_000_00, shareBasisPoints: 4783 });
    for (const row of c.rows) expect(row.totalPoisha).toBe(row.byFund.reduce((n, v) => n + v, 0));
    expect(c.totalsByFund.reduce((n, v) => n + v, 0)).toBe(c.totalPoisha);
  });

  it("gives HealthTech alone the grant sheet's shares", async () => {
    const o = await overview("?entity=lab&tag=lab_grant");
    const only = (await overview("?tag=lab_grant")).categories;
    expect(only.funds.map((f) => f.id)).toEqual(["fund_lab_grant", HT]);
    expect(o.categories.funds.map((f) => f.id)).toEqual(["fund_lab_grant", HT]);
    const ht = await json<{ summary: { categories: { name: string; shareBasisPoints: number }[] } }>("GET", `/api/v1/funds/${HT}`, { as: TANVIR });
    expect(ht.summary.categories.map((r) => r.shareBasisPoints)).toEqual([4241, 4074, 1297, 179, 209]);
  });
});

describe("filters", () => {
  it("filters by tag across funds, months, key figures and the breakdown", async () => {
    const lab = await overview("?tag=lab_grant");
    expect(lab.tag).toBe("lab_grant");
    expect(lab.funds.map((f) => f.id)).toEqual(["fund_lab_grant", HT]);
    expect(lab.keyFigures).toMatchObject({ totalAwardPoisha: 45_00_000_00 + 2_25_000_00, totalSpentPoisha: 33_29_110_00 + 35_840_00, activeProjects: 2, pendingExpenses: 2 });
    const company = await overview("?tag=company_fund");
    expect(company.funds.every((f) => f.tags.includes("company_fund"))).toBe(true);
    expect(company.keyFigures.pendingExpenses).toBe(0);
    expect(company.keyFigures.totalAwardPoisha + lab.keyFigures.totalAwardPoisha).toBe((await overview()).keyFigures.totalAwardPoisha);
  });

  it("filters by shown status and returns empty sections when nothing matches", async () => {
    const closed = await overview("?status=closed");
    expect(closed.funds).toEqual([]);
    expect(closed.portfolio).toEqual({ rows: [], total: { awardPoisha: 0, spentPoisha: 0, pendingPoisha: 0, remainingPoisha: 0, burnedBasisPoints: 0 } });
    expect(closed.categories.rows.map((r) => r.totalPoisha)).toEqual([0, 0, 0, 0, 0]);
    expect(closed.keyFigures).toMatchObject({ totalAwardPoisha: 0, burnRateBasisPoints: 0, activeProjects: 0, pendingExpenses: 0 });
  });

  it("shows a fund that starts later as planned, outside active projects", async () => {
    const created = await call("POST", "/api/v1/funds", {
      as: TANVIR,
      body: { name: "Air quality sensing pilot", code: "AQ", tags: ["lab_grant", "company_fund"], entityId: "lab", type: "grant", source: "Bangladesh Climate Fund", totalPoisha: 1_00_000_00, startsOn: "2027-01-01", endsOn: "2027-12-31", status: "active" },
    });
    expect(created.status).toBe(201);
    const planned = await overview("?status=planned");
    expect(planned.portfolio.rows.map((r) => [r.code, r.status, r.tags])).toEqual([["AQ", "planned", ["company_fund", "lab_grant"]]]);
    expect(planned.keyFigures).toMatchObject({ activeProjects: 0, totalAwardPoisha: 1_00_000_00, burnRateBasisPoints: 0 });
    // Both tags: listed under either filter.
    expect((await overview("?tag=company_fund")).funds.some((f) => f.code === "AQ")).toBe(true);
    expect((await overview("?tag=lab_grant")).funds.some((f) => f.code === "AQ")).toBe(true);
    expect((await overview()).keyFigures.activeProjects).toBe(5);
  });
});
