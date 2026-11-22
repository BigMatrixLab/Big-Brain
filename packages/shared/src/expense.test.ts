import { describe, expect, it } from "vitest";
import { addToAccount, categoryOfHead, emptyAccountTotals, expenseAccounts, headOfCategory, requestCategoryOf, spendingByProject } from "./expense";

describe("expense categories", () => {
  it("maps budget heads onto the sheet's five categories", () => {
    expect(categoryOfHead("Field work")).toBe("data_collection");
    expect(categoryOfHead("Travel")).toBe("transportation");
    expect(categoryOfHead("Equipment")).toBe("equipment");
    expect(categoryOfHead("Salary")).toBe("salary");
    expect(categoryOfHead("Software")).toBe("other");
    expect(categoryOfHead(null)).toBe("other");
    // The finance sheet's own names work too.
    expect(categoryOfHead("RA salary")).toBe("salary");
    expect(categoryOfHead("Data collection")).toBe("data_collection");
    expect(categoryOfHead("Transportation")).toBe("transportation");
    expect(categoryOfHead("Others")).toBe("other");
  });

  it("suggests a head per request category and reads old rows from their head", () => {
    expect(headOfCategory("data_collection")).toBe("Field work");
    expect(headOfCategory("other")).toBeNull();
    expect(requestCategoryOf("equipment", "Travel")).toBe("equipment");
    expect(requestCategoryOf(null, "Travel")).toBe("transportation");
    // Salary is never a request category.
    expect(requestCategoryOf(null, "Salary")).toBe("other");
    expect(requestCategoryOf("salary", null)).toBe("other");
  });
});

describe("expense accounts", () => {
  it("counts approved as due and paid as paid, nothing else", () => {
    const t = emptyAccountTotals();
    expect(addToAccount(t, "approved", 300_00)).toBe(true);
    expect(addToAccount(t, "paid", 1_250_50)).toBe(true);
    expect(addToAccount(t, "pending", 99_00)).toBe(false);
    expect(addToAccount(t, "rejected", 99_00)).toBe(false);
    expect(t).toEqual({ totalPoisha: 1_550_50, paidPoisha: 1_250_50, duePoisha: 300_00, requests: 2 });
  });

  it("groups by project and person, projects A to Z and Other last", () => {
    const nadia = { id: "n", name: "Nadia" };
    const asif = { id: "a", name: "Asif" };
    const monsoon = { id: "m", name: "Monsoon" };
    const ledger = { id: "l", name: "Ledger" };
    const { rows, totals } = expenseAccounts([
      { person: nadia, project: null, status: "approved", amountPoisha: 100 },
      { person: nadia, project: monsoon, status: "paid", amountPoisha: 200 },
      { person: nadia, project: monsoon, status: "approved", amountPoisha: 50 },
      { person: asif, project: monsoon, status: "approved", amountPoisha: 70, count: 2 },
      { person: asif, project: ledger, status: "rejected", amountPoisha: 999 },
      { person: asif, project: ledger, status: "paid", amountPoisha: 30 },
    ]);
    expect(rows.map((r) => `${r.project?.name ?? "Other"}/${r.person.name}`)).toEqual(["Ledger/Asif", "Monsoon/Asif", "Monsoon/Nadia", "Other/Nadia"]);
    expect(rows[2]).toMatchObject({ totalPoisha: 250, paidPoisha: 200, duePoisha: 50, requests: 2 });
    expect(rows[1]?.requests).toBe(2);
    expect(totals).toEqual({ totalPoisha: 450, paidPoisha: 230, duePoisha: 220, requests: 6 });
  });
});

describe("spending by project", () => {
  it("splits sums into categories, projects A to Z, no project last", () => {
    const projects: Record<string, { id: string; name: string }> = { m: { id: "m", name: "Monsoon" }, b: { id: "b", name: "Bangla" } };
    const rows = spendingByProject(
      [
        { projectId: "m", head: "Travel", amountPoisha: 100 },
        { projectId: "m", head: "Field work", amountPoisha: 40 },
        { projectId: null, head: "Office", amountPoisha: 5 },
        { projectId: "gone", head: "Salary", amountPoisha: 7 },
        { projectId: "b", head: "Equipment", amountPoisha: 9 },
      ],
      (id) => projects[id] ?? null,
    );
    expect(rows.map((r) => r.project?.name ?? null)).toEqual(["Bangla", "Monsoon", null]);
    expect(rows[1]).toMatchObject({ totalPoisha: 140, byCategory: { transportation: 100, data_collection: 40, equipment: 0, salary: 0, other: 0 } });
    // An unknown project counts as no project.
    expect(rows[2]).toMatchObject({ totalPoisha: 12, byCategory: { other: 5, salary: 7 } });
  });
});
