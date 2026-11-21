import { describe, expect, it } from "vitest";
import type { FinanceTransaction, Fund } from "@big-brain/types";
import {
  draftFromFund,
  emptyFundDraft,
  expenseSortKey,
  filterRegister,
  fundPace,
  matchesTag,
  piText,
  REGISTER_DEFAULT,
  registerTotals,
  tagsText,
  toFundInput,
  validateFundDraft,
} from "./fund-view";

const person = { id: "usr_a", name: "Nadia Karim", role: { id: "r", name: "Research Assistant", color: "#000000", defaultLevel: "member" as const } };

function txn(partial: Partial<FinanceTransaction>): FinanceTransaction {
  return {
    id: "t",
    fundId: "f",
    direction: "expense",
    occurredOn: "2026-03-05",
    budgetHeadId: "h1",
    budgetHeadName: "Equipment",
    description: "x",
    counterparty: null,
    amountPoisha: 100,
    project: null,
    receipt: null,
    createdBy: person,
    createdAt: "2026-03-05T05:00:00Z",
    expenseRequestId: null,
    expenseNo: null,
    payee: null,
    receiptRef: null,
    status: "approved",
    voidedAt: null,
    voidedBy: null,
    voidReason: null,
    ...partial,
  };
}

const rows = [
  txn({ id: "1", expenseNo: "EXP-HT-001", amountPoisha: 3_800_00 }),
  txn({ id: "2", expenseNo: "EXP-HT-011", amountPoisha: 1_150_00, status: "pending", occurredOn: "2026-05-18" }),
  txn({ id: "3", expenseNo: "EXP-HT-012", amountPoisha: 520_00, status: "planned", budgetHeadId: "h2", occurredOn: "2026-05-22" }),
  txn({ id: "4", expenseNo: "EXP-HT-002", amountPoisha: 9_99, voidedAt: "2026-03-06T00:00:00Z", status: "void" }),
  txn({ id: "5", direction: "income", budgetHeadId: null, amountPoisha: 2_25_000_00, occurredOn: "2026-02-01" }),
];

describe("register", () => {
  it("counts approved expenses as disbursed, keeps planned and pending apart and skips void", () => {
    expect(registerTotals(rows)).toEqual({ disbursedPoisha: 3_800_00, waitingPoisha: 1_670_00, incomePoisha: 2_25_000_00, rows: 5 });
  });

  it("shows expenses by default and filters by status, category and month", () => {
    expect(filterRegister(rows, REGISTER_DEFAULT).map((t) => t.id)).toEqual(["1", "2", "3", "4"]);
    expect(filterRegister(rows, { ...REGISTER_DEFAULT, status: "void" }).map((t) => t.id)).toEqual(["4"]);
    expect(filterRegister(rows, { ...REGISTER_DEFAULT, headId: "h2" }).map((t) => t.id)).toEqual(["3"]);
    expect(filterRegister(rows, { ...REGISTER_DEFAULT, month: "2026-05" }).map((t) => t.id)).toEqual(["2", "3"]);
    expect(filterRegister(rows, { ...REGISTER_DEFAULT, direction: "income" }).map((t) => t.id)).toEqual(["5"]);
  });

  it("sorts expense ids by number, past 999 too", () => {
    const keys = ["EXP-HT-1000", "EXP-HT-002", "EXP-HT-010"].map((expenseNo) => expenseSortKey({ expenseNo, occurredOn: "2026-01-01" }));
    expect([...keys].sort()).toEqual([keys[1], keys[2], keys[0]]);
    expect(expenseSortKey({ expenseNo: null, occurredOn: "2026-01-01" }) > keys[0]!).toBe(true);
  });
});

describe("fund header", () => {
  const fund = { tags: ["lab_grant", "company_fund"], pi: null, piName: "Dr Outside" } as unknown as Fund;
  it("labels tags in a fixed order and filters by tag", () => {
    expect(tagsText(["company_fund", "lab_grant"])).toBe("Lab grant, Company fund");
    expect(matchesTag(fund, "company_fund")).toBe(true);
    expect(matchesTag({ tags: ["lab_grant"] }, "company_fund")).toBe(false);
    expect(matchesTag({ tags: [] }, "all")).toBe(true);
  });
  it("names the PI from the person or the typed name", () => {
    expect(piText(fund)).toBe("Dr Outside");
    expect(piText({ pi: person, piName: null })).toBe("Nadia Karim");
    expect(piText({ pi: null, piName: null })).toBeNull();
  });
});

describe("fund form", () => {
  const draft = { ...emptyFundDraft(), name: "HealthTech", code: " ht ", source: "NIH", totalPoisha: 2_25_000_00, startsOn: "2026-02-01", endsOn: "2027-01-31", piUserId: "usr_t", piName: "ignored", raIds: ["usr_a"] };

  it("passes a complete draft and sends a clean input", () => {
    expect(validateFundDraft(draft)).toEqual({});
    expect(toFundInput(draft)).toMatchObject({ code: "HT", piUserId: "usr_t", piName: null, projectId: null, awardId: null, raIds: ["usr_a"], tags: ["lab_grant"] });
    expect(toFundInput({ ...draft, piMode: "outside", piName: " Dr Outside " })).toMatchObject({ piUserId: null, piName: "Dr Outside" });
  });

  it("says how to fix each field", () => {
    const e = validateFundDraft({ ...emptyFundDraft(), tags: [], code: "1", endsOn: "2026-01-01", startsOn: "2026-02-01" });
    expect(Object.keys(e).sort()).toEqual(["code", "endsOn", "name", "source", "tags", "totalPoisha"]);
    expect(e.endsOn).toMatch(/on or after the start/);
  });

  it("round-trips a fund", () => {
    const fund = {
      name: "HealthTech",
      code: "HT",
      tags: ["lab_grant"],
      entityId: "lab",
      type: "grant",
      source: "NIH",
      totalPoisha: 2_25_000_00,
      startsOn: "2026-02-01",
      endsOn: "2027-01-31",
      status: "active",
      project: null,
      pi: null,
      piName: "Dr Outside",
      ras: [person],
      awardId: "NIH-R01-HT-2026",
    } as unknown as Fund;
    const d = draftFromFund(fund);
    expect(d).toMatchObject({ piMode: "outside", raIds: ["usr_a"] });
    expect(toFundInput(d)).toMatchObject({ code: "HT", piName: "Dr Outside", awardId: "NIH-R01-HT-2026", totalPoisha: 2_25_000_00 });
  });
});

describe("fundPace", () => {
  const fund = { startsOn: "2026-01-01", endsOn: "2026-12-31" };
  it("is the share of the duration gone, counting both ends", () => {
    expect(fundPace(fund, "2026-01-01")).toBe(0.3);
    expect(fundPace(fund, "2026-07-02")).toBe(50.1);
    expect(fundPace(fund, "2026-12-31")).toBe(100);
  });
  it("clamps before the start and after the end", () => {
    expect(fundPace(fund, "2025-06-01")).toBe(0);
    expect(fundPace(fund, "2027-03-01")).toBe(100);
  });
  it("is null when the dates are unusable", () => {
    expect(fundPace({ startsOn: "2026-05-01", endsOn: "2026-04-01" }, "2026-04-15")).toBeNull();
    expect(fundPace({ startsOn: "", endsOn: "2026-04-01" }, "2026-04-15")).toBeNull();
  });
});
