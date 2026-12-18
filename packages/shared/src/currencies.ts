import { formatTaka, formatTakaCompact } from "./money";

/**
 * Currencies for amounts that are not taka (a funding call from a foreign funder). One entry per country, as in the
 * phone country list: the flag and the country name come with the code. Country and currency names come from the
 * runtime's Intl data, so this file holds only the ISO country code and the ISO 4217 code of its money.
 *
 * An amount in any currency is stored like taka: integer hundredths ("poisha") of the currency, so 12.50 is 1250.
 * Nothing is converted between currencies.
 */

export const DEFAULT_CURRENCY = "BDT";

// ISO 3166 country code : ISO 4217 currency code. Where countries share a currency (EUR, USD, XOF...) each is listed.
const RAW =
  "BD:BDT,AF:AFN,AL:ALL,DZ:DZD,AD:EUR,AO:AOA,AG:XCD,AR:ARS,AM:AMD,AU:AUD,AT:EUR,AZ:AZN,BS:BSD,BH:BHD,BB:BBD,BY:BYN,BE:EUR,BZ:BZD," +
  "BJ:XOF,BT:BTN,BO:BOB,BA:BAM,BW:BWP,BR:BRL,BN:BND,BG:EUR,BF:XOF,BI:BIF,CV:CVE,KH:KHR,CM:XAF,CA:CAD,CF:XAF,TD:XAF,CL:CLP,CN:CNY," +
  "CO:COP,KM:KMF,CG:XAF,CD:CDF,CR:CRC,CI:XOF,HR:EUR,CU:CUP,CY:EUR,CZ:CZK,DK:DKK,DJ:DJF,DM:XCD,DO:DOP,EC:USD,EG:EGP,SV:USD,GQ:XAF," +
  "ER:ERN,EE:EUR,SZ:SZL,ET:ETB,FJ:FJD,FI:EUR,FR:EUR,GA:XAF,GM:GMD,GE:GEL,DE:EUR,GH:GHS,GR:EUR,GD:XCD,GT:GTQ,GN:GNF,GW:XOF,GY:GYD," +
  "HT:HTG,HN:HNL,HK:HKD,HU:HUF,IS:ISK,IN:INR,ID:IDR,IR:IRR,IQ:IQD,IE:EUR,IL:ILS,IT:EUR,JM:JMD,JP:JPY,JO:JOD,KZ:KZT,KE:KES,KI:AUD," +
  "KP:KPW,KR:KRW,XK:EUR,KW:KWD,KG:KGS,LA:LAK,LV:EUR,LB:LBP,LS:LSL,LR:LRD,LY:LYD,LI:CHF,LT:EUR,LU:EUR,MO:MOP,MG:MGA,MW:MWK,MY:MYR," +
  "MV:MVR,ML:XOF,MT:EUR,MH:USD,MR:MRU,MU:MUR,MX:MXN,FM:USD,MD:MDL,MC:EUR,MN:MNT,ME:EUR,MA:MAD,MZ:MZN,MM:MMK,NA:NAD,NR:AUD,NP:NPR," +
  "NL:EUR,NZ:NZD,NI:NIO,NE:XOF,NG:NGN,MK:MKD,NO:NOK,OM:OMR,PK:PKR,PW:USD,PS:ILS,PA:PAB,PG:PGK,PY:PYG,PE:PEN,PH:PHP,PL:PLN,PT:EUR," +
  "QA:QAR,RO:RON,RU:RUB,RW:RWF,KN:XCD,LC:XCD,VC:XCD,WS:WST,SM:EUR,ST:STN,SA:SAR,SN:XOF,RS:RSD,SC:SCR,SL:SLE,SG:SGD,SK:EUR,SI:EUR," +
  "SB:SBD,SO:SOS,ZA:ZAR,SS:SSP,ES:EUR,LK:LKR,SD:SDG,SR:SRD,SE:SEK,CH:CHF,SY:SYP,TW:TWD,TJ:TJS,TZ:TZS,TH:THB,TL:USD,TG:XOF,TO:TOP," +
  "TT:TTD,TN:TND,TR:TRY,TM:TMT,TV:AUD,UG:UGX,UA:UAH,AE:AED,GB:GBP,US:USD,UY:UYU,UZ:UZS,VU:VUV,VA:EUR,VE:VES,VN:VND,YE:YER,ZM:ZMW,ZW:ZWG";

export interface CurrencyCountry {
  /** ISO 3166 country code, which names the flag file. */
  iso: string;
  /** "Bangladesh". */
  country: string;
  /** ISO 4217 code, "BDT". */
  code: string;
  /** "Bangladeshi Taka". */
  name: string;
}

function displayNames(type: "region" | "currency"): { of: (code: string) => string | undefined } {
  try {
    return new Intl.DisplayNames("en", { type });
  } catch {
    return { of: () => undefined };
  }
}

/** Every country with its currency: Bangladesh first (the team's own), then by country name. */
export const CURRENCY_COUNTRIES: CurrencyCountry[] = (() => {
  const regions = displayNames("region");
  const currencies = displayNames("currency");
  const list = RAW.split(",").map((entry) => {
    const [iso = "", code = ""] = entry.split(":");
    return { iso, country: regions.of(iso) ?? iso, code, name: currencies.of(code) ?? code };
  });
  const [first, ...rest] = list;
  return [first!, ...rest.sort((a, b) => a.country.localeCompare(b.country))];
})();

const BY_CODE = new Map<string, CurrencyCountry>();
for (const entry of CURRENCY_COUNTRIES) {
  // The first country listed for a shared currency is the one whose flag stands for it ("EUR" shows Germany's).
  if (!BY_CODE.has(entry.code)) BY_CODE.set(entry.code, entry);
}
// Shared currencies show the flag of the country people expect first.
const FLAG_FOR: Record<string, string> = { EUR: "DE", USD: "US", XOF: "SN", XAF: "CM", XCD: "AG", AUD: "AU", CHF: "CH", ILS: "IL" };
for (const [code, iso] of Object.entries(FLAG_FOR)) {
  const hit = CURRENCY_COUNTRIES.find((c) => c.iso === iso && c.code === code);
  if (hit) BY_CODE.set(code, hit);
}

/** True for a code in the list above. */
export function isCurrencyCode(code: string): boolean {
  return BY_CODE.has(code);
}

/** The country whose flag and name stand for a currency code, or undefined for an unknown code. */
export function currencyEntry(code: string): CurrencyCountry | undefined {
  return BY_CODE.get(code);
}

function partsOf(code: string): Intl.NumberFormatPart[] {
  try {
    return new Intl.NumberFormat("en-US", { style: "currency", currency: code, currencyDisplay: "narrowSymbol" }).formatToParts(1);
  } catch {
    return [];
  }
}

/** "৳" for BDT, "$" for USD, "€" for EUR; the code itself when the runtime has no short sign. */
export function currencySymbol(code: string): string {
  if (code === DEFAULT_CURRENCY) return "৳";
  return partsOf(code).find((p) => p.type === "currency")?.value ?? code;
}

/** 1250 -> "$12.50", 12500000 BDT -> "৳1,25,000.00". Always two decimals: amounts are kept in hundredths. */
export function formatMoney(minor: number, code: string = DEFAULT_CURRENCY): string {
  if (code === DEFAULT_CURRENCY) return formatTaka(minor);
  if (!Number.isSafeInteger(minor)) throw new TypeError("Amounts must be integer hundredths");
  try {
    return new Intl.NumberFormat("en-US", { style: "currency", currency: code, currencyDisplay: "narrowSymbol", minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(minor / 100);
  } catch {
    return `${code} ${(minor / 100).toFixed(2)}`;
  }
}

/** Short form for stat cards: ৳1.25 lakh for taka, $1.2M for dollars. */
export function formatMoneyCompact(minor: number, code: string = DEFAULT_CURRENCY): string {
  if (code === DEFAULT_CURRENCY) return formatTakaCompact(minor);
  try {
    return new Intl.NumberFormat("en-US", { style: "currency", currency: code, currencyDisplay: "narrowSymbol", notation: "compact", maximumFractionDigits: 2 }).format(minor / 100);
  } catch {
    return `${code} ${Math.round(minor / 100)}`;
  }
}

/** The amounts in a list, added up per currency, in the order each currency first appears: [["BDT", 1200000], ["USD", 50000]]. */
export function sumByCurrency<T>(items: readonly T[], amount: (item: T) => number, currency: (item: T) => string): [string, number][] {
  const totals = new Map<string, number>();
  for (const item of items) totals.set(currency(item), (totals.get(currency(item)) ?? 0) + amount(item));
  return [...totals];
}

/** "৳12.0 lakh + $50K" for a list of per-currency totals, or "" when empty. */
export function formatMoneyTotals(totals: readonly [string, number][]): string {
  return [...totals].sort((a, b) => (a[0] === DEFAULT_CURRENCY ? -1 : b[0] === DEFAULT_CURRENCY ? 1 : 0)).map(([code, minor]) => formatMoneyCompact(minor, code)).join(" + ");
}
