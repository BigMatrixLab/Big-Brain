import { describe, expect, it } from "vitest";
import {
  basisPoints,
  effectiveFundStatus,
  expenseNumber,
  formatBasisPoints,
  nextNumber,
  normaliseFundCode,
  receiptReference,
  summariseSheet,
  type ExpenseSum,
} from "./fund-sheet";

const taka = (n: number) => n * 100;

describe("basis points", () => {
  it("rounds half up in integers", () => {
    expect(basisPoints(taka(35_840), taka(2_25_000))).toBe(1593);
    expect(basisPoints(1, 3)).toBe(3333);
    expect(basisPoints(1, 8)).toBe(1250);
    expect(basisPoints(5, 100_000)).toBe(1);
    expect(basisPoints(0, 0)).toBe(0);
    expect(basisPoints(10, 0)).toBe(0);
  });
  it("formats as a percentage with two decimals", () => {
    expect(formatBasisPoints(1593)).toBe("15.93%");
    expect(formatBasisPoints(10_000)).toBe("100.00%");
    expect(formatBasisPoints(5)).toBe("0.05%");
    expect(formatBasisPoints(-50)).toBe("-0.50%");
  });
  it("rejects floats", () => {
    expect(() => basisPoints(1.5, 10)).toThrow();
  });
});

describe("numbers and codes", () => {
  it("builds expense and receipt references", () => {
    expect(expenseNumber("HT", 1)).toBe("EXP-HT-001");
    expect(expenseNumber("HT", 1000)).toBe("EXP-HT-1000");
    expect(receiptReference(2001)).toBe("RCP-2001");
    expect(receiptReference(7)).toBe("RCP-0007");
  });
  it("finds the next number after the highest with the prefix", () => {
    expect(nextNumber(["EXP-HT-001", "EXP-HT-012", "EXP-AB-090", null], "EXP-HT-")).toBe(13);
    expect(nextNumber([], "EXP-HT-")).toBe(1);
    expect(nextNumber(["RCP-2012", "RCP-x"], "RCP-", 1001)).toBe(2013);
    expect(nextNumber([], "RCP-", 1001)).toBe(1001);
  });
  it("normalises a typed fund code", () => {
    expect(normaliseFundCode(" ht-26 ")).toBe("HT26");
    expect(normaliseFundCode("abcdefghij")).toBe("ABCDEFGH");
  });
  it("follows the dates unless closed", () => {
    expect(effectiveFundStatus("active", "2026-12-01", "2026-11-21")).toBe("planned");
    expect(effectiveFundStatus("planned", "2026-02-01", "2026-11-21")).toBe("active");
    expect(effectiveFundStatus("closed", "2026-02-01", "2026-11-21")).toBe("closed");
  });
});

describe("summariseSheet", () => {
  // The owner's HealthTech example.
  const categories = [
    { id: "ra", name: "RA salary", allocatedPoisha: null, removed: false },
    { id: "eq", name: "Equipment", allocatedPoisha: taka(60_000), removed: false },
    { id: "dc", name: "Data collection", allocatedPoisha: null, removed: false },
    { id: "tr", name: "Transportation", allocatedPoisha: null, removed: false },
    { id: "ot", name: "Others", allocatedPoisha: null, removed: false },
    { id: "gone", name: "Printing", allocatedPoisha: null, removed: true },
  ];
  const sums: ExpenseSum[] = [
    { headId: "ra", status: "approved", total: taka(15_200) },
    { headId: "eq", status: "approved", total: taka(14_600) },
    { headId: "dc", status: "approved", total: taka(4_650) },
    { headId: "tr", status: "approved", total: taka(640) },
    { headId: "tr", status: "pending", total: taka(1_150) },
    { headId: "ot", status: "approved", total: taka(750) },
    { headId: "ot", status: "pending", total: taka(520) },
    { headId: "ot", status: "planned", total: taka(300) },
  ];

  it("counts approved expenses only and splits them by category", () => {
    const s = summariseSheet(taka(2_25_000), categories, sums);
    expect(s.spentPoisha).toBe(taka(35_840));
    expect(s.remainingPoisha).toBe(taka(1_89_160));
    expect(s.utilisationBasisPoints).toBe(1593);
    expect(s.pendingPoisha).toBe(taka(1_670));
    expect(s.plannedPoisha).toBe(taka(300));
    expect(s.categories.map((c) => [c.name, c.spentPoisha, c.shareBasisPoints])).toEqual([
      ["RA salary", taka(15_200), 4241],
      ["Equipment", taka(14_600), 4074],
      ["Data collection", taka(4_650), 1297],
      ["Transportation", taka(640), 179],
      ["Others", taka(750), 209],
    ]);
    expect(s.categories.reduce((n, c) => n + c.spentPoisha, 0)).toBe(s.spentPoisha);
    for (const n of [s.spentPoisha, s.remainingPoisha, s.utilisationBasisPoints, ...s.categories.map((c) => c.shareBasisPoints)]) expect(Number.isSafeInteger(n)).toBe(true);
  });

  it("keeps a removed category only while it holds spending", () => {
    const s = summariseSheet(taka(1_000), categories, [...sums, { headId: "gone", status: "approved", total: taka(10) }]);
    expect(s.categories.find((c) => c.id === "gone")).toMatchObject({ removed: true, spentPoisha: taka(10) });
  });

  it("returns zero shares when nothing is spent", () => {
    const s = summariseSheet(0, categories, []);
    expect(s.utilisationBasisPoints).toBe(0);
    expect(s.categories.every((c) => c.shareBasisPoints === 0)).toBe(true);
  });
});
