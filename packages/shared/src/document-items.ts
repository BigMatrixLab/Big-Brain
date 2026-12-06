/** Same shape as `DocumentLineItem` in @big-brain/types (shared does not depend on types). */
export interface DocumentLineItem {
  description: string;
  unit: string;
  quantity: number;
  unitPrice: number;
}

/**
 * Line items on vouchers, orders, quotations and invoices. Stored in a document field as a JSON
 * string; prices are integer poisha and quantities have at most two decimals, so every amount is
 * integer poisha too.
 */

export const MAX_LINE_ITEMS = 30;

function isItem(value: unknown): value is DocumentLineItem {
  if (!value || typeof value !== "object") return false;
  const v = value as Record<string, unknown>;
  return (
    typeof v.description === "string" &&
    typeof v.unit === "string" &&
    typeof v.quantity === "number" &&
    Number.isFinite(v.quantity) &&
    typeof v.unitPrice === "number" &&
    Number.isSafeInteger(v.unitPrice)
  );
}

/** The rows in an `items` field. Anything that is not a valid list reads as no rows. */
export function parseLineItems(value: unknown): DocumentLineItem[] {
  if (typeof value !== "string" || !value) return [];
  try {
    const parsed: unknown = JSON.parse(value);
    return Array.isArray(parsed) ? parsed.filter(isItem) : [];
  } catch {
    return [];
  }
}

export function serializeLineItems(items: DocumentLineItem[]): string {
  return JSON.stringify(items.map(({ description, unit, quantity, unitPrice }) => ({ description, unit, quantity, unitPrice })));
}

/** Quantity x unit price, rounded to whole poisha. Quantities are kept to two decimals. */
export function lineAmount(item: DocumentLineItem): number {
  const hundredths = Math.round(item.quantity * 100);
  return Math.round((hundredths * item.unitPrice) / 100);
}

export function itemsTotal(items: DocumentLineItem[]): number {
  return items.reduce((sum, item) => sum + lineAmount(item), 0);
}

/** VAT on an amount at a percentage (two decimals at most), rounded to whole poisha. */
export function vatAmount(poisha: number, ratePercent: number): number {
  return Math.round((poisha * Math.round(ratePercent * 100)) / 10_000);
}

/** Problems with an `items` value, as one message, or null when it is fine. */
export function lineItemsProblem(value: unknown, required: boolean): string | null {
  if (value === undefined || value === "") return required ? "Add at least one item." : null;
  if (typeof value !== "string") return "Add the items as a list.";
  let parsed: unknown;
  try {
    parsed = JSON.parse(value);
  } catch {
    return "Add the items as a list.";
  }
  if (!Array.isArray(parsed)) return "Add the items as a list.";
  if (parsed.length === 0) return required ? "Add at least one item." : null;
  if (parsed.length > MAX_LINE_ITEMS) return `Use at most ${MAX_LINE_ITEMS} items.`;
  for (const [i, row] of parsed.entries()) {
    if (!isItem(row)) return `Row ${i + 1} is incomplete. Give it a description, quantity and price.`;
    if (!row.description.trim()) return `Describe the item in row ${i + 1}.`;
    if (row.description.length > 300) return `Shorten the description in row ${i + 1} to 300 characters.`;
    if (row.unit.length > 20) return `Shorten the unit in row ${i + 1} to 20 characters.`;
    if (row.quantity < 0 || Math.abs(row.quantity * 100 - Math.round(row.quantity * 100)) > 1e-6) {
      return `Enter a quantity of 0 or more in row ${i + 1}, with at most two decimals.`;
    }
    if (row.unitPrice < 0) return `Enter a price of 0 or more in row ${i + 1}.`;
  }
  return null;
}

const ONES = ["", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve", "thirteen", "fourteen", "fifteen", "sixteen", "seventeen", "eighteen", "nineteen"];
const TENS = ["", "", "twenty", "thirty", "forty", "fifty", "sixty", "seventy", "eighty", "ninety"];

function belowHundred(n: number): string {
  if (n < 20) return ONES[n] ?? "";
  const ones = n % 10;
  return `${TENS[Math.floor(n / 10)]}${ones ? `-${ONES[ones]}` : ""}`;
}

/** Whole number in words with lakh and crore: 105900 -> "one lakh five thousand nine hundred". */
export function numberInWords(n: number): string {
  if (!Number.isSafeInteger(n) || n < 0) throw new TypeError("Expected a whole number of 0 or more");
  if (n === 0) return "zero";
  const parts: string[] = [];
  const crore = Math.floor(n / 1_00_00_000);
  const lakh = Math.floor(n / 1_00_000) % 100;
  const thousand = Math.floor(n / 1000) % 100;
  const hundred = Math.floor(n / 100) % 10;
  const rest = n % 100;
  if (crore) parts.push(`${numberInWords(crore)} crore`);
  if (lakh) parts.push(`${belowHundred(lakh)} lakh`);
  if (thousand) parts.push(`${belowHundred(thousand)} thousand`);
  if (hundred) parts.push(`${ONES[hundred]} hundred`);
  if (rest) parts.push(belowHundred(rest));
  return parts.join(" ");
}

/** Integer poisha in words for vouchers and invoices: "Taka one lakh five thousand and fifty poisha only". */
export function takaInWords(poisha: number): string {
  if (!Number.isSafeInteger(poisha)) throw new TypeError("Amounts must be integer poisha");
  const abs = Math.abs(poisha);
  const taka = Math.floor(abs / 100);
  const paisa = abs % 100;
  const words = `Taka ${numberInWords(taka)}${paisa ? ` and ${belowHundred(paisa)} poisha` : ""} only`;
  return poisha < 0 ? `Minus ${words.charAt(0).toLowerCase()}${words.slice(1)}` : words;
}
