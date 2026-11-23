import { describe, expect, it } from "vitest";
import type { Fund } from "@big-brain/types";
import { categoryRows, expenseSortKey, fundDraft, fundInputFrom, OUTSIDE_PI, sharePct, suggestCode, validateFund } from "./fund-view";

const head = (id: string, name: Fund["heads"][number]["name"], allocatedPoisha: number, spentPoisha: number) => ({ id, fundId: "f", name, allocatedPoisha, spentPoisha, remainingPoisha: allocatedPoisha - spentPoisha });

const fund: Fund = {
  id: "f",
  name: "HealthTech",
  type: "grant",
  source: "NIH",
  entityId: "lab",
  totalPoisha: 2_25_000_00,
  startsOn: "2026-02-01",
  endsOn: "2027-01-31",
  receivedPoisha: 2_25_000_00,
  spentPoisha: 1_00_000_00,
  balancePoisha: 1_25_000_00,
  heads: [head("h1", "Travel", 20_000_00, 25_000_00), head("h2", "Field work", 50_000_00, 40_000_00), head("h3", "Software", 10_000_00, 5_000_00), head("h4", "Office", 10_000_00, 30_000_00)],
  status: "active",
  code: "HT",
  project: null,
  pi: null,
  piName: "Dr Outside",
  assistants: [],
  assistantSalaries: {},
  awardId: null,
};

describe("category rows", () => {
  it("groups heads into the sheet categories with their share of all spending", () => {
    const { rows, spentPoisha } = categoryRows(fund);
    expect(rows.map((r) => r.label)).toEqual(["Data collection", "Transportation", "Others"]);
    expect(rows.find((r) => r.category === "other")).toMatchObject({ spentPoisha: 35_000_00, allocatedPoisha: 20_000_00, share: "35.0%", heads: ["Software", "Office"] });
    expect(spentPoisha).toBe(fund.spentPoisha);
  });

  it("shows shares to one decimal", () => {
    expect(sharePct(1, 3)).toBe("33.3%");
    expect(sharePct(5, 0)).toBe("0.0%");
  });
});

describe("expense ids", () => {
  it("sorts EXP-HT-010 after EXP-HT-009 and unnumbered rows last", () => {
    const a = { expenseNo: "EXP-HT-009", occurredOn: "2026-11-01", createdAt: "x" };
    const b = { expenseNo: "EXP-HT-010", occurredOn: "2026-10-01", createdAt: "x" };
    const c = { expenseNo: null, occurredOn: "2026-01-01", createdAt: "x" };
    expect([c, b, a].sort((x, y) => expenseSortKey(x).localeCompare(expenseSortKey(y)))).toEqual([a, b, c]);
  });
});

describe("fund form", () => {
  it("starts a new grant with the sheet's five categories and needs title, funder and award", () => {
    const draft = fundDraft(null, "2026-11-22");
    expect(draft.heads.map((h) => h.name)).toEqual(["RA salary", "Equipment", "Data collection", "Transportation", "Others"]);
    expect(Object.keys(validateFund(draft)).sort()).toEqual(["name", "source", "totalPoisha"]);
    expect(validateFund({ ...draft, name: "HT", source: "NIH", totalPoisha: 0, endsOn: "2026-01-01" }).endsOn).toMatch(/on or after/);
    expect(validateFund({ ...draft, name: "HT", source: "NIH", totalPoisha: 0, code: "H-T" }).code).toMatch(/2 to 8/);
  });

  it("keeps an outside PI by name and skips blank new categories", () => {
    const draft = fundDraft(fund, "2026-11-22");
    expect(draft.pi).toBe(OUTSIDE_PI);
    // Salary and Equipment have no head yet, so they come as blank rows.
    expect(draft.heads.filter((h) => !h.id).map((h) => h.name)).toEqual(["RA salary", "Equipment"]);
    const input = fundInputFrom({ ...draft, heads: draft.heads.map((h) => (h.name === "Equipment" ? { ...h, allocatedPoisha: 5_000_00 } : h)) });
    expect(input).toMatchObject({ piUserId: null, piName: "Dr Outside", code: "HT" });
    expect(input.heads?.map((h) => h.name)).toEqual(["Travel", "Field work", "Software", "Office", "Equipment"]);
  });

  it("suggests a code from the title", () => {
    expect(suggestCode("HealthTech remote patient monitoring")).toBe("HRPM");
  });
});
