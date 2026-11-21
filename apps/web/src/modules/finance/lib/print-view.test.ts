import { describe, expect, it } from "vitest";
import { overview, sheet } from "./export-fixtures.test-data";
import { fundReport, overviewReport } from "./print-view";

const TODAY = "2026-11-21";

describe("fund print view", () => {
  const report = fundReport(sheet, TODAY);

  it("uses the fund's letterhead, title and PDF name", () => {
    expect(report.entityId).toBe("lab");
    expect(report.title).toBe("HealthTech - Remote Patient Monitoring");
    expect(report.fileName).toBe("HealthTech-fund-sheet-2026-11-21.pdf");
    expect(report.exportedOn).toBe("Sat 21 Nov 2026");
  });

  it("maps the header and computed blocks with formatted money and dates", () => {
    expect(report.details.find((d) => d.label === "Project duration")?.value).toBe("Sun 1 Feb 2026 to Sun 31 Jan 2027");
    expect(report.details.find((d) => d.label === "Principal investigator (PI)")?.value).toBe("Tahmina Akter");
    expect(report.budget).toEqual([
      { label: "Total award amount", value: "৳2,25,000.00" },
      { label: "Total spent", value: "৳30,500.00" },
      { label: "Remaining balance", value: "৳1,94,500.00" },
      { label: "Budget utilization", value: "13.56%" },
      { label: "Project status", value: "Active" },
    ]);
  });

  it("maps the category summary and register with totals", () => {
    expect(report.categories.rows[0]?.cells).toEqual(["RA salary", "৳25,000.00", "81.97%"]);
    expect(report.categories.total).toEqual(["Total", "৳30,500.00", "100.00%"]);
    expect(report.registerTitle).toBe("Grant expense register");
    expect(report.register.columns.filter((c) => c.numeric).map((c) => c.label)).toEqual(["Amount"]);
    expect(report.register.rows[0]?.cells).toEqual(["EXP-HT-001", "Sat 28 Feb 2026", "RA salary", "RA salary, February", "Nadia Karim", "৳25,000.00", "RCP-2001", "Approved"]);
    expect(report.register.rows.map((r) => Boolean(r.struck))).toEqual([false, false, false, true]);
    expect(report.register.total[0]).toBe("Total expenses disbursed");
    expect(report.register.total[5]).toBe("৳30,500.00");
    expect(report.note).toBe("Only approved expenses count. Not counted yet: ৳3,000.00 pending and ৳0.00 planned.");
  });

  it("leaves out unset grant fields for a company fund", () => {
    const company = fundReport({ ...sheet, fund: { ...sheet.fund, tags: ["company_fund"], pi: null, ras: [], awardId: null } }, TODAY);
    expect(company.details.map((d) => d.label)).toEqual(["Project title", "Project duration", "Funder or source"]);
    expect(company.registerTitle).toBe("Expense register");
  });
});

describe("overview print view", () => {
  const report = overviewReport(overview, TODAY);

  it("prints neutral when funds of both entities are listed, with the filters", () => {
    expect(report.entityId).toBeNull();
    expect(report.filters).toBe("Entity: All · Tag: Lab grant · Status: All");
    expect(report.fileName).toBe("finance-portfolio-2026-11-21.pdf");
  });

  it("maps key figures, portfolio and breakdown", () => {
    expect(report.figures.map((f) => f.value)).toEqual(["৳3,25,000.00", "৳80,500.00", "৳2,44,500.00", "24.77%", "2", "3"]);
    expect(report.figures[0]?.caption).toBe("Across all awards");
    expect(report.portfolio.rows[0]?.cells.slice(0, 4)).toEqual(["HealthTech - Remote Patient Monitoring", "Tahmina Akter", "Nadia Karim, Ayesha Siddiqua", "Sun 1 Feb 2026 to Sun 31 Jan 2027"]);
    expect(report.portfolio.total).toEqual(["Total portfolio", "", "", "", "৳3,25,000.00", "৳80,500.00", "৳2,44,500.00", "24.77%", ""]);
    expect(report.breakdown.columns.map((c) => c.label)).toEqual(["Expense category", "HealthTech", "Air quality", "Total portfolio", "% of total"]);
    expect(report.breakdown.total).toEqual(["Total", "৳30,500.00", "৳50,000.00", "৳80,500.00", "100.00%"]);
  });
});
