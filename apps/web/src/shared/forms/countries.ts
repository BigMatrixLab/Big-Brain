/** A country for the phone field: ISO code, name and calling code (without the +). */
export interface DialCountry {
  iso: string;
  name: string;
  dial: string;
}

// ISO 3166 code | name | calling code. Where several countries share a code (+1, +7, +44),
// the first one listed wins when a saved number is read back.
const RAW =
  "BD|Bangladesh|880;IN|India|91;PK|Pakistan|92;NP|Nepal|977;LK|Sri Lanka|94;BT|Bhutan|975;MV|Maldives|960;" +
  "US|United States|1;CA|Canada|1;GB|United Kingdom|44;DE|Germany|49;FR|France|33;NL|Netherlands|31;BE|Belgium|32;" +
  "LU|Luxembourg|352;CH|Switzerland|41;AT|Austria|43;IT|Italy|39;ES|Spain|34;PT|Portugal|351;IE|Ireland|353;" +
  "DK|Denmark|45;SE|Sweden|46;NO|Norway|47;FI|Finland|358;IS|Iceland|354;PL|Poland|48;CZ|Czechia|420;SK|Slovakia|421;" +
  "HU|Hungary|36;RO|Romania|40;BG|Bulgaria|359;GR|Greece|30;CY|Cyprus|357;MT|Malta|356;HR|Croatia|385;SI|Slovenia|386;" +
  "RS|Serbia|381;BA|Bosnia and Herzegovina|387;ME|Montenegro|382;MK|North Macedonia|389;AL|Albania|355;XK|Kosovo|383;" +
  "EE|Estonia|372;LV|Latvia|371;LT|Lithuania|370;UA|Ukraine|380;BY|Belarus|375;MD|Moldova|373;RU|Russia|7;KZ|Kazakhstan|7;" +
  "TR|Turkey|90;GE|Georgia|995;AM|Armenia|374;AZ|Azerbaijan|994;UZ|Uzbekistan|998;TM|Turkmenistan|993;TJ|Tajikistan|992;" +
  "KG|Kyrgyzstan|996;AF|Afghanistan|93;IR|Iran|98;IQ|Iraq|964;SY|Syria|963;LB|Lebanon|961;JO|Jordan|962;IL|Israel|972;" +
  "PS|Palestine|970;SA|Saudi Arabia|966;AE|United Arab Emirates|971;QA|Qatar|974;BH|Bahrain|973;KW|Kuwait|965;OM|Oman|968;" +
  "YE|Yemen|967;EG|Egypt|20;LY|Libya|218;TN|Tunisia|216;DZ|Algeria|213;MA|Morocco|212;SD|Sudan|249;SS|South Sudan|211;" +
  "ET|Ethiopia|251;ER|Eritrea|291;DJ|Djibouti|253;SO|Somalia|252;KE|Kenya|254;UG|Uganda|256;TZ|Tanzania|255;RW|Rwanda|250;" +
  "BI|Burundi|257;CD|DR Congo|243;CG|Congo|242;GA|Gabon|241;CM|Cameroon|237;NG|Nigeria|234;GH|Ghana|233;CI|Côte d'Ivoire|225;" +
  "SN|Senegal|221;ML|Mali|223;BF|Burkina Faso|226;NE|Niger|227;TD|Chad|235;CF|Central African Republic|236;BJ|Benin|229;" +
  "TG|Togo|228;LR|Liberia|231;SL|Sierra Leone|232;GN|Guinea|224;GW|Guinea-Bissau|245;GM|Gambia|220;MR|Mauritania|222;" +
  "CV|Cape Verde|238;AO|Angola|244;ZM|Zambia|260;ZW|Zimbabwe|263;MW|Malawi|265;MZ|Mozambique|258;BW|Botswana|267;" +
  "NA|Namibia|264;ZA|South Africa|27;LS|Lesotho|266;SZ|Eswatini|268;MG|Madagascar|261;MU|Mauritius|230;SC|Seychelles|248;" +
  "KM|Comoros|269;CN|China|86;HK|Hong Kong|852;MO|Macau|853;TW|Taiwan|886;JP|Japan|81;KR|South Korea|82;KP|North Korea|850;" +
  "MN|Mongolia|976;MM|Myanmar|95;TH|Thailand|66;LA|Laos|856;KH|Cambodia|855;VN|Vietnam|84;MY|Malaysia|60;SG|Singapore|65;" +
  "ID|Indonesia|62;PH|Philippines|63;BN|Brunei|673;TL|Timor-Leste|670;AU|Australia|61;NZ|New Zealand|64;PG|Papua New Guinea|675;" +
  "FJ|Fiji|679;SB|Solomon Islands|677;VU|Vanuatu|678;WS|Samoa|685;TO|Tonga|676;MX|Mexico|52;GT|Guatemala|502;BZ|Belize|501;" +
  "SV|El Salvador|503;HN|Honduras|504;NI|Nicaragua|505;CR|Costa Rica|506;PA|Panama|507;CU|Cuba|53;HT|Haiti|509;" +
  "DO|Dominican Republic|1;JM|Jamaica|1;TT|Trinidad and Tobago|1;CO|Colombia|57;VE|Venezuela|58;EC|Ecuador|593;PE|Peru|51;" +
  "BO|Bolivia|591;BR|Brazil|55;PY|Paraguay|595;UY|Uruguay|598;AR|Argentina|54;CL|Chile|56;GY|Guyana|592;SR|Suriname|597";

/** Countries by name, Bangladesh first (most of the team dials +880). */
export const DIAL_COUNTRIES: DialCountry[] = (() => {
  const list = RAW.split(";").map((entry) => {
    const [iso = "", name = "", dial = ""] = entry.split("|");
    return { iso, name, dial };
  });
  const [first, ...rest] = list;
  return first ? [first, ...rest.sort((a, b) => a.name.localeCompare(b.name))] : rest;
})();

export const DEFAULT_DIAL_COUNTRY: DialCountry = DIAL_COUNTRIES[0] ?? { iso: "BD", name: "Bangladesh", dial: "880" };

// Order used to read a saved number back: the RAW order, so +1 is the United States and +7 is Russia.
const READ_ORDER: DialCountry[] = RAW.split(";").map((entry) => {
  const [iso = "", name = "", dial = ""] = entry.split("|");
  return { iso, name, dial };
});

/**
 * Splits a stored number ("+880 1712 345678") into its country and the rest.
 * The longest matching calling code wins. Numbers without a + keep the fallback country.
 */
export function splitPhone(value: string, fallback: DialCountry = DEFAULT_DIAL_COUNTRY): { country: DialCountry; national: string } {
  const trimmed = value.trim();
  if (!trimmed.startsWith("+")) return { country: fallback, national: trimmed };
  const digits = trimmed.slice(1).replace(/\D/g, "");
  let best: DialCountry | undefined;
  for (const country of READ_ORDER) {
    if (digits.startsWith(country.dial) && (!best || country.dial.length > best.dial.length)) best = country;
  }
  // Keep the chosen country when it shares the code (Canada stays Canada).
  if (best && fallback.dial === best.dial) best = fallback;
  if (!best) return { country: fallback, national: trimmed.slice(1).trim() };
  // Drop the code's digits from the front, keeping the spacing the person typed after them.
  let skip = best.dial.length;
  let i = 1;
  while (i < trimmed.length && skip > 0) {
    if (/\d/.test(trimmed[i] ?? "")) skip -= 1;
    i += 1;
  }
  return { country: best, national: trimmed.slice(i).trim() };
}

/** "+880 1712 345678"; empty when no number is typed. */
export function joinPhone(country: DialCountry, national: string): string {
  // The trunk 0 ("01712...") is dropped after a calling code, except in Italy where it stays.
  const rest = (country.iso === "IT" ? national : national.replace(/^\s*0+/, "")).trim();
  return rest ? `+${country.dial} ${rest}` : "";
}
