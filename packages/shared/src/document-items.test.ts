import { describe, expect, it } from "vitest";
import { itemsTotal, lineAmount, lineItemsProblem, numberInWords, parseLineItems, serializeLineItems, takaInWords, vatAmount } from "./document-items";

describe("document line items", () => {
  const items = [
    { description: "27-inch monitor", unit: "pcs", quantity: 2, unitPrice: 28_500_00 },
    { description: "HDMI cable", unit: "pcs", quantity: 2.5, unitPrice: 650_33 },
  ];

  it("round-trips through the stored string", () => {
    expect(parseLineItems(serializeLineItems(items))).toEqual(items);
    expect(parseLineItems("not json")).toEqual([]);
    expect(parseLineItems(undefined)).toEqual([]);
  });

  it("keeps every amount in whole poisha", () => {
    expect(lineAmount(items[0]!)).toBe(57_000_00);
    expect(lineAmount(items[1]!)).toBe(1_625_83);
    expect(itemsTotal(items)).toBe(58_625_83);
    expect(vatAmount(1_00_000_00, 15)).toBe(15_000_00);
    expect(vatAmount(333, 7.5)).toBe(25);
  });

  it("explains what is wrong with a list", () => {
    expect(lineItemsProblem("", true)).toBe("Add at least one item.");
    expect(lineItemsProblem("", false)).toBeNull();
    expect(lineItemsProblem("[]", true)).toBe("Add at least one item.");
    expect(lineItemsProblem(serializeLineItems(items), true)).toBeNull();
    expect(lineItemsProblem(serializeLineItems([{ ...items[0]!, description: " " }]), true)).toBe("Describe the item in row 1.");
    expect(lineItemsProblem(serializeLineItems([{ ...items[0]!, quantity: 1.234 }]), true)).toMatch(/two decimals/);
    expect(lineItemsProblem(JSON.stringify([{ description: "x" }]), true)).toMatch(/incomplete/);
  });

  it("writes amounts in words with lakh and crore", () => {
    expect(numberInWords(0)).toBe("zero");
    expect(numberInWords(105_900)).toBe("one lakh five thousand nine hundred");
    expect(numberInWords(2_05_00_021)).toBe("two crore five lakh twenty-one");
    expect(takaInWords(4_60_000_00)).toBe("Taka four lakh sixty thousand only");
    expect(takaInWords(1_250_50)).toBe("Taka one thousand two hundred fifty and fifty poisha only");
  });
});
