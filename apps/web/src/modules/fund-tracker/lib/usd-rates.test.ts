import { describe, expect, it } from "vitest";
import { cleanRates, totalIn } from "./usd-rates";

describe("pipeline in one currency", () => {
  const rates = { USD: 1, BDT: 125, EUR: 0.8, JPY: 160 };

  it("adds every currency up as taka, in hundredths", () => {
    // ৳12,500 + $1,000 + €400 + ¥16,000 = ৳12,500 + ৳1,25,000 + ৳62,500 + ৳12,500.
    expect(totalIn([["BDT", 12_500_00], ["USD", 1_000_00], ["EUR", 400_00], ["JPY", 16_000_00]], rates, "BDT")).toBe(2_12_500_00);
  });

  it("can add up in dollars too", () => {
    expect(totalIn([["BDT", 12_500_00], ["USD", 1_000_00]], rates, "USD")).toBe(1_100_00);
  });

  it("gives no total when a currency has no rate, rather than leaving a call out", () => {
    expect(totalIn([["USD", 100], ["XYZ", 100]], rates)).toBeNull();
  });

  it("keeps only real rates from the response", () => {
    expect(cleanRates({ USD: 1, BDT: 125, bad: 2, EUR: -1, GBP: "0.78", JPY: Number.NaN })).toEqual({ USD: 1, BDT: 125 });
    expect(cleanRates({ BDT: 125 })).toBeNull();
    expect(cleanRates(null)).toBeNull();
  });
});
