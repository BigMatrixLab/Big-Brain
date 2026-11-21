import { describe, expect, it } from "vitest";
import { categoryBreakdown, matchesPortfolioFilter, portfolioKeyFigures, portfolioRow, portfolioTotals, type PortfolioFund } from "./portfolio";

const taka = (n: number) => n * 100;

const healthTech: PortfolioFund = {
  id: "ht",
  name: "HealthTech",
  code: "HT",
  tags: ["lab_grant"],
  status: "active",
  awardPoisha: taka(2_25_000),
  spentPoisha: taka(35_840),
  pendingPoisha: taka(1_670),
  categories: [
    { name: "RA salary", spentPoisha: taka(15_200) },
    { name: "Equipment", spentPoisha: taka(14_600) },
    { name: "Data collection", spentPoisha: taka(4_650) },
    { name: "Transportation", spentPoisha: taka(640) },
    { name: "Others", spentPoisha: taka(750) },
  ],
};

const ops: PortfolioFund = {
  id: "ops",
  name: "Operating",
  code: "OPS",
  tags: ["company_fund"],
  status: "closed",
  awardPoisha: taka(1_00_000),
  spentPoisha: taka(60_000),
  pendingPoisha: 0,
  categories: [
    { name: "Software", spentPoisha: taka(10_000) },
    { name: " equipment ", spentPoisha: taka(20_000) },
    { name: "Salary", spentPoisha: taka(30_000) },
  ],
};

describe("portfolio filters", () => {
  it("matches tags and shown status", () => {
    expect(matchesPortfolioFilter(healthTech, "lab_grant", "active")).toBe(true);
    expect(matchesPortfolioFilter(healthTech, "company_fund")).toBe(false);
    expect(matchesPortfolioFilter({ tags: ["lab_grant", "company_fund"], status: "planned" }, "company_fund", "planned")).toBe(true);
    expect(matchesPortfolioFilter(ops, "all", "active")).toBe(false);
    expect(matchesPortfolioFilter(ops)).toBe(true);
  });
});

describe("key figures and totals", () => {
  it("sums awards and approved spending, with burn rate in basis points", () => {
    expect(portfolioTotals([healthTech, ops])).toEqual({ awardPoisha: taka(3_25_000), spentPoisha: taka(95_840), pendingPoisha: taka(1_670), remainingPoisha: taka(2_29_160), burnedBasisPoints: 2949 });
    const k = portfolioKeyFigures([healthTech, ops], { expenses: 2, expensesPoisha: taka(1_670), requests: 3, requestsPoisha: taka(900) });
    expect(k).toMatchObject({ totalAwardPoisha: taka(3_25_000), burnRateBasisPoints: 2949, activeProjects: 1, pendingApprovals: 5 });
  });

  it("is all zeros with no funds", () => {
    expect(portfolioTotals([])).toEqual({ awardPoisha: 0, spentPoisha: 0, pendingPoisha: 0, remainingPoisha: 0, burnedBasisPoints: 0 });
  });

  it("builds a row with remaining and % burned", () => {
    const row = portfolioRow(
      { id: "ht", name: "HealthTech", code: "HT", tags: ["lab_grant"], effectiveStatus: "active", pi: { id: "p" }, piName: null, ras: [{ id: "r" }], startsOn: "2026-02-01", endsOn: "2027-01-31" },
      { awardPoisha: taka(2_25_000), spentPoisha: taka(35_840), pendingPoisha: 0 },
    );
    expect(row).toMatchObject({ fundId: "ht", status: "active", remainingPoisha: taka(1_89_160), burnedBasisPoints: 1593, pi: { id: "p" }, ras: [{ id: "r" }] });
  });
});

describe("category breakdown", () => {
  it("puts the sheet's five first, merges names ignoring case and spaces, then the rest by size", () => {
    const b = categoryBreakdown([healthTech, ops]);
    expect(b.rows.map((r) => r.name)).toEqual(["RA salary", "Equipment", "Data collection", "Transportation", "Others", "Salary", "Software"]);
    expect(b.rows[1]).toEqual({ name: "Equipment", byFund: [taka(14_600), taka(20_000)], totalPoisha: taka(34_600), shareBasisPoints: 3610 });
    expect(b.totalsByFund).toEqual([taka(35_840), taka(60_000)]);
    expect(b.totalPoisha).toBe(taka(95_840));
  });

  it("gives HealthTech alone the grant sheet's shares", () => {
    const b = categoryBreakdown([healthTech]);
    expect(b.rows.map((r) => r.shareBasisPoints)).toEqual([4241, 4074, 1297, 179, 209]);
  });

  it("keeps the five rows at zero when nothing is listed", () => {
    const b = categoryBreakdown([]);
    expect(b.rows.map((r) => [r.name, r.totalPoisha, r.byFund])).toEqual([
      ["RA salary", 0, []],
      ["Equipment", 0, []],
      ["Data collection", 0, []],
      ["Transportation", 0, []],
      ["Others", 0, []],
    ]);
    expect(b.totalPoisha).toBe(0);
  });
});
