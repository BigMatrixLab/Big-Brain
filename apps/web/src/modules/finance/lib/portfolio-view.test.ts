import { describe, expect, it } from "vitest";
import type { PortfolioRow } from "@big-brain/types";
import { burnTone, filterPatch, parseStatusFilter, parseTagFilter, rowPiText, rowRasText, sortPortfolio } from "./portfolio-view";

const person = (id: string, name: string) => ({ id, name, avatarUrl: null, roleColor: null }) as unknown as PortfolioRow["ras"][number];

function row(over: Partial<PortfolioRow>): PortfolioRow {
  return {
    fundId: "f",
    name: "Fund",
    code: null,
    tags: ["lab_grant"],
    status: "active",
    pi: null,
    piName: null,
    ras: [],
    startsOn: "2026-01-01",
    endsOn: "2026-12-31",
    awardPoisha: 0,
    spentPoisha: 0,
    pendingPoisha: 0,
    remainingPoisha: 0,
    burnedBasisPoints: 0,
    ...over,
  };
}

const rows = [
  row({ fundId: "a", name: "Operating", status: "closed", awardPoisha: 600_00, burnedBasisPoints: 5825, startsOn: "2026-01-01" }),
  row({ fundId: "b", name: "HealthTech", pi: person("p", "Tahmina Akter"), ras: [person("n", "Nadia Karim")], awardPoisha: 225_00, burnedBasisPoints: 1593, startsOn: "2026-02-01" }),
  row({ fundId: "c", name: "Air quality", status: "planned", piName: "Dr Rahman", awardPoisha: 100_00, burnedBasisPoints: 0, startsOn: "2027-01-01" }),
];

describe("portfolio filters in the URL", () => {
  it("reads known values and falls back to all", () => {
    expect(parseTagFilter("lab_grant")).toBe("lab_grant");
    expect(parseTagFilter("grant")).toBe("all");
    expect(parseTagFilter(null)).toBe("all");
    expect(parseStatusFilter("closed")).toBe("closed");
    expect(parseStatusFilter("open")).toBe("all");
  });

  it("drops the parameter for all", () => {
    expect(filterPatch("tag", "all")).toEqual({ tag: null });
    expect(filterPatch("status", "active")).toEqual({ status: "active" });
  });
});

describe("portfolio sorting", () => {
  it("keeps the server order when unsorted", () => {
    expect(sortPortfolio(rows, null).map((r) => r.fundId)).toEqual(["a", "b", "c"]);
  });

  it("sorts money and shares as integers both ways", () => {
    expect(sortPortfolio(rows, { columnId: "award", direction: "descending" }).map((r) => r.fundId)).toEqual(["a", "b", "c"]);
    expect(sortPortfolio(rows, { columnId: "burned", direction: "ascending" }).map((r) => r.fundId)).toEqual(["c", "b", "a"]);
  });

  it("sorts names, dates and status in a useful order", () => {
    expect(sortPortfolio(rows, { columnId: "name", direction: "ascending" }).map((r) => r.name)).toEqual(["Air quality", "HealthTech", "Operating"]);
    expect(sortPortfolio(rows, { columnId: "duration", direction: "descending" }).map((r) => r.fundId)).toEqual(["c", "b", "a"]);
    expect(sortPortfolio(rows, { columnId: "status", direction: "ascending" }).map((r) => r.status)).toEqual(["active", "planned", "closed"]);
  });

  it("puts funds without a PI or RAs last in either direction", () => {
    expect(sortPortfolio(rows, { columnId: "pi", direction: "ascending" }).map((r) => r.fundId)).toEqual(["c", "b", "a"]);
    expect(sortPortfolio(rows, { columnId: "pi", direction: "descending" }).map((r) => r.fundId)).toEqual(["b", "c", "a"]);
    expect(sortPortfolio(rows, { columnId: "ras", direction: "descending" }).map((r) => r.fundId)).toEqual(["b", "a", "c"]);
  });
});

describe("portfolio text", () => {
  it("names the PI and RAs", () => {
    expect(rowPiText(rows[1]!)).toBe("Tahmina Akter");
    expect(rowPiText(rows[2]!)).toBe("Dr Rahman");
    expect(rowPiText(rows[0]!)).toBeNull();
    expect(rowRasText(rows[1]!)).toBe("Nadia Karim");
    expect(rowRasText(rows[0]!)).toBeNull();
  });

  it("flags burn rates near and over the award", () => {
    expect(burnTone(8_999)).toBe("default");
    expect(burnTone(9_000)).toBe("attention");
    expect(burnTone(10_000)).toBe("attention");
    expect(burnTone(10_001)).toBe("danger");
  });
});
