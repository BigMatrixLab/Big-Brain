import { describe, expect, it } from "vitest";
import { formatTaka, formatTakaCompact, parseTaka } from "./money";

describe("formatTaka", () => {
  it("uses lakh grouping and two decimals", () => {
    expect(formatTaka(12_500_000)).toBe("৳1,25,000.00");
    expect(formatTaka(1_250_000_000)).toBe("৳1,25,00,000.00");
    expect(formatTaka(99_950)).toBe("৳999.50");
    expect(formatTaka(5)).toBe("৳0.05");
  });
  it("handles signs and options", () => {
    expect(formatTaka(-250_000)).toBe("-৳2,500.00");
    expect(formatTaka(250_000, { signed: true })).toBe("+৳2,500.00");
    expect(formatTaka(12_500_000, { symbol: false, decimals: false })).toBe("1,25,000");
  });
  it("rejects non-integer poisha", () => {
    expect(() => formatTaka(1.5)).toThrow();
  });
});

describe("formatTakaCompact", () => {
  it("switches to lakh and crore", () => {
    expect(formatTakaCompact(8_500_000)).toBe("৳85,000");
    expect(formatTakaCompact(12_500_000)).toBe("৳1.25 lakh");
    expect(formatTakaCompact(2_400_000_000)).toBe("৳2.4 crore");
  });
});

describe("parseTaka", () => {
  it("reads typed amounts into poisha", () => {
    expect(parseTaka("1,25,000")).toBe(12_500_000);
    expect(parseTaka("৳ 250.5")).toBe(25_050);
    expect(parseTaka("0.05")).toBe(5);
  });
  it("rejects invalid input", () => {
    expect(parseTaka("12.345")).toBeNull();
    expect(parseTaka("abc")).toBeNull();
    expect(parseTaka("")).toBeNull();
  });
});
