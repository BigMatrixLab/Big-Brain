import { describe, expect, it } from "vitest";
import type { CellObject, Row } from "write-excel-file/browser";
import { fileSlug, fundFileName, overviewEntity, overviewFileName, registerLines } from "./export-data";
import { overview, sheet } from "./export-fixtures.test-data";
import { dayCell, fundWorkbook, moneyCell, overviewWorkbook, PERCENT_FORMAT, sheetName, TAKA_FORMAT } from "./export-workbook";

const TODAY = "2026-11-21";

const cell = (row: Row | undefined, i: number) => row?.[i] as CellObject | null | undefined;
const texts = (row: Row | undefined) => (row ?? []).map((c) => (c && typeof c === "object" && "value" in c ? c.value : c));
const rowStarting = (rows: Row[], text: string) => rows.find((r) => cell(r, 0)?.value === text);

describe("file names", () => {
  it("uses the fund's short name and today", () => {
    expect(fileSlug("HealthTech - Remote Patient Monitoring")).toBe("HealthTech");
    expect(fileSlug("Lab research grant 2026")).toBe("Lab-research-grant-2026");
    expect(fundFileName(sheet.fund, TODAY, "xlsx")).toBe("HealthTech-fund-sheet-2026-11-21.xlsx");
    expect(overviewFileName(TODAY, "xlsx")).toBe("finance-portfolio-2026-11-21.xlsx");
  });

  it("keeps sheet names inside Excel's rules", () => {
    expect(sheetName("Grant - HT")).toBe("Grant - HT");
    expect(sheetName("A/B: [draft]?")).toBe("A B draft");
    expect(sheetName("x".repeat(40))).toHaveLength(31);
  });
});

describe("cells", () => {
  it("writes money as a number of taka with the lakh-grouped taka format", () => {
    expect(moneyCell(2_25_000_00)).toMatchObject({ type: Number, value: 225000, format: TAKA_FORMAT });
    expect(moneyCell(12_345)).toMatchObject({ value: 123.45 });
    expect(() => moneyCell(1.5)).toThrow(TypeError);
    expect(TAKA_FORMAT).toContain('[>=100000]"৳"##\\,##\\,##0.00');
  });

  it("writes days as real dates at UTC midnight", () => {
    const d = dayCell("2026-02-01");
    expect(d.type).toBe(Date);
    expect((d.value as Date).toISOString()).toBe("2026-02-01T00:00:00.000Z");
    expect(d.format).toBe("yyyy-mm-dd");
  });
});

describe("fund workbook", () => {
  const book = fundWorkbook(sheet, TODAY);
  const [grant, flat] = book.sheets;
  const rows = grant?.data ?? [];

  it("has the grant tab and a flat register tab, both with a frozen top row", () => {
    expect(book.fileName).toBe("HealthTech-fund-sheet-2026-11-21.xlsx");
    expect(book.sheets.map((s) => s.sheet)).toEqual(["Grant - HT", "Expense register"]);
    expect(book.sheets.map((s) => s.stickyRowsCount)).toEqual([1, 1]);
    expect(grant?.columns).toHaveLength(8);
  });

  it("puts the header block beside the computed block", () => {
    const title = rowStarting(rows, "Project title");
    expect(cell(title, 1)?.value).toBe("HealthTech - Remote Patient Monitoring");
    expect(cell(title, 4)?.value).toBe("Total award amount");
    expect(cell(title, 5)).toMatchObject({ value: 225000, format: TAKA_FORMAT });
    expect(cell(rowStarting(rows, "Assigned RAs"), 1)?.value).toBe("Nadia Karim, Ayesha Siddiqua");
    expect(cell(rowStarting(rows, "Project duration"), 1)?.value).toBe("2026-02-01 to 2027-01-31");
    expect(cell(rowStarting(rows, "Project duration"), 5)).toMatchObject({ value: 0.1356, format: PERCENT_FORMAT });
    expect(cell(rowStarting(rows, "Grant award ID"), 5)?.value).toBe("Active");
  });

  it("writes the category summary with shares and a total row", () => {
    const header = rowStarting(rows, "Expense category");
    expect(texts(header)).toEqual(["Expense category", "Total spent", "% of total"]);
    expect(cell(header, 0)?.fontWeight).toBe("bold");
    const ra = rowStarting(rows, "RA salary");
    expect(cell(ra, 1)?.value).toBe(25000);
    expect(cell(ra, 2)).toMatchObject({ value: 0.8197, format: PERCENT_FORMAT });
    const total = rowStarting(rows, "Total");
    expect(cell(total, 1)?.value).toBe(30500);
    expect(cell(total, 2)?.value).toBe(1);
  });

  it("lists expenses only, by Expense ID, with void rows struck and a disbursed total", () => {
    const header = rows.findIndex((r) => cell(r, 0)?.value === "Expense ID");
    expect(cell(rows[header - 1], 0)?.value).toBe("Grant expense register");
    expect(texts(rows[header])).toEqual(["Expense ID", "Date", "Category", "Description", "Vendor / Payee", "Amount", "Receipt ref", "Status"]);
    const body = rows.slice(header + 1, header + 5);
    expect(body.map((r) => cell(r, 0)?.value)).toEqual(["EXP-HT-001", "EXP-HT-002", "EXP-HT-003", "EXP-HT-004"]);
    expect(cell(body[0], 4)?.value).toBe("Nadia Karim");
    expect(cell(body[0], 5)).toMatchObject({ type: Number, value: 25000, format: TAKA_FORMAT });
    expect(cell(body[2], 7)?.value).toBe("Pending");
    expect(cell(body[3], 7)?.value).toBe("Void");
    expect(cell(body[3], 3)?.textDecoration).toEqual({ strikethrough: true });
    const disbursed = rowStarting(rows, "Total expenses disbursed");
    expect(cell(disbursed, 5)?.value).toBe(30500);
    expect(cell(disbursed, 0)?.columnSpan).toBe(5);
  });

  it("repeats the register on its own tab with the header on row 1", () => {
    expect(texts(flat?.data[0])[0]).toBe("Expense ID");
    expect(flat?.data).toHaveLength(registerLines(sheet).length + 2);
  });
});

describe("overview workbook", () => {
  const book = overviewWorkbook(overview, TODAY);
  const tab = book.sheets[0];
  const rows = tab?.data ?? [];

  it("is one Overview tab with a frozen title row", () => {
    expect(book.fileName).toBe("finance-portfolio-2026-11-21.xlsx");
    expect(book.sheets.map((s) => s.sheet)).toEqual(["Overview"]);
    expect(tab?.stickyRowsCount).toBe(1);
    expect(texts(rows[1])[0]).toBe("Big Brain · Exported 2026-11-21 · Entity: All · Tag: Lab grant · Status: All");
  });

  it("writes the key figures with values and captions", () => {
    expect(texts(rows[3])).toEqual(["Total grant awards", "Total expenses", "Remaining balance", "Portfolio burn rate", "Active projects", "Pending approvals"]);
    expect(texts(rows[4])).toEqual([325000, 80500, 244500, 0.2477, 2, 3]);
    expect(cell(rows[4], 3)?.format).toBe(PERCENT_FORMAT);
    expect(texts(rows[5])[0]).toBe("Across all awards");
  });

  it("writes the master funding portfolio with a total row", () => {
    const header = rowStarting(rows, "Project");
    expect(texts(header)).toEqual(["Project", "Principal investigator", "Assigned RAs", "Project duration", "Total award", "Total spent", "Remaining balance", "% burned", "Status"]);
    const air = rowStarting(rows, "Air quality");
    expect(texts(air)).toEqual(["Air quality", "Dr Rahman", "", "2027-01-01 to 2027-12-31", 100000, 50000, 50000, 0.5, "Planned"]);
    const total = rowStarting(rows, "Total portfolio");
    expect(texts(total).slice(4, 8)).toEqual([325000, 80500, 244500, 0.2477]);
  });

  it("writes the category breakdown with a column per fund, total and share", () => {
    const header = rowStarting(rows, "Expense category");
    expect(texts(header)).toEqual(["Expense category", "HealthTech", "Air quality", "Total portfolio", "% of total"]);
    expect(texts(rowStarting(rows, "RA salary"))).toEqual(["RA salary", 25000, 50000, 75000, 0.9317]);
    expect(texts(rows.at(-1))).toEqual(["Total", 30500, 50000, 80500, 1]);
  });

  it("prints on the Lab letterhead only when every fund is Lab", () => {
    expect(overviewEntity(overview)).toBeNull();
    expect(overviewEntity({ ...overview, funds: [overview.funds[0]!] })).toBe("lab");
    expect(overviewEntity({ ...overview, entity: "solutions" })).toBe("solutions");
  });
});
