/**
 * Money is stored as integer poisha (1 taka = 100 poisha). Never use floats
 * for amounts; format to taka only for display.
 */

/** Groups digits the South Asian way: 1,25,000 and 1,25,00,000. */
function groupLakh(digits: string): string {
  if (digits.length <= 3) return digits;
  const last3 = digits.slice(-3);
  const rest = digits.slice(0, -3);
  return `${rest.replace(/\B(?=(\d{2})+(?!\d))/g, ",")},${last3}`;
}

export interface FormatTakaOptions {
  /** Show the ৳ sign. Default true. */
  symbol?: boolean;
  /** Show poisha as two decimals. Default true. */
  decimals?: boolean;
  /** Prefix positive amounts with +. Default false. */
  signed?: boolean;
}

/** 12500000 poisha -> "৳1,25,000.00". */
export function formatTaka(poisha: number, options: FormatTakaOptions = {}): string {
  if (!Number.isSafeInteger(poisha)) throw new TypeError("Amounts must be integer poisha");
  const { symbol = true, decimals = true, signed = false } = options;
  const negative = poisha < 0;
  const abs = Math.abs(poisha);
  const taka = Math.floor(abs / 100);
  const paisa = abs % 100;
  const body = groupLakh(String(taka)) + (decimals ? `.${String(paisa).padStart(2, "0")}` : "");
  const sign = negative ? "-" : signed && poisha > 0 ? "+" : "";
  return `${sign}${symbol ? "৳" : ""}${body}`;
}

/** Compact form for charts and stat cards: ৳1.25 lakh, ৳2.4 crore, ৳85,000. */
export function formatTakaCompact(poisha: number): string {
  const taka = Math.round(poisha / 100);
  const abs = Math.abs(taka);
  const sign = taka < 0 ? "-" : "";
  if (abs >= 1_00_00_000) return `${sign}৳${trim(abs / 1_00_00_000)} crore`;
  if (abs >= 1_00_000) return `${sign}৳${trim(abs / 1_00_000)} lakh`;
  return `${sign}৳${groupLakh(String(abs))}`;
}

function trim(value: number): string {
  return value.toFixed(2).replace(/\.?0+$/, "");
}

/**
 * Parses what a person typed ("1,25,000.5", "৳ 250") into poisha.
 * Returns null when it is not a valid amount with at most two decimals.
 */
export function parseTaka(input: string): number | null {
  const cleaned = input.replace(/[৳,\s]/g, "");
  if (!/^-?\d+(\.\d{1,2})?$/.test(cleaned)) return null;
  const negative = cleaned.startsWith("-");
  const [whole = "0", fraction = ""] = cleaned.replace("-", "").split(".");
  const poisha = Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
  if (!Number.isSafeInteger(poisha)) return null;
  return negative ? -poisha : poisha;
}
