import { describe, expect, it } from "vitest";
import { deadlineState, fundTypeOfOpportunity, positionAt, suggestFundCode } from "./fund-tracker";

describe("fund tracker rules", () => {
  it("places a card between its neighbours without moving them", () => {
    expect(positionAt([], 0)).toBe(1000);
    expect(positionAt([1000, 2000], 0)).toBe(0);
    expect(positionAt([1000, 2000], 1)).toBe(1500);
    expect(positionAt([1000, 2000], 9)).toBe(3000);
  });

  it("marks deadlines soon within 7 days and overdue once passed", () => {
    const today = "2026-11-23";
    expect(deadlineState(null, today)).toBe("none");
    expect(deadlineState("2026-11-22", today)).toBe("overdue");
    expect(deadlineState("2026-11-23", today)).toBe("today");
    expect(deadlineState("2026-11-30", today)).toBe("soon");
    expect(deadlineState("2026-12-01", today)).toBe("upcoming");
  });

  it("maps call types to fund types and suggests a code", () => {
    expect(fundTypeOfOpportunity("fellowship")).toBe("grant");
    expect(fundTypeOfOpportunity("investment")).toBe("investment");
    expect(fundTypeOfOpportunity("contract")).toBe("client");
    expect(suggestFundCode("Air quality sensing pilot")).toBe("AQSP");
  });
});
