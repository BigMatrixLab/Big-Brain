/**
 * The country for the device's time zone, so the sign-in readout can say
 * "Bangladesh" without asking for location permission. Zones are grouped by
 * ISO 3166 country code, including the common old aliases (Asia/Dacca,
 * Asia/Calcutta). Country names come from Intl.DisplayNames.
 */
const ZONES: Record<string, string> = {
  BD: "Asia/Dhaka Asia/Dacca",
  IN: "Asia/Kolkata Asia/Calcutta",
  PK: "Asia/Karachi",
  NP: "Asia/Kathmandu Asia/Katmandu",
  LK: "Asia/Colombo",
  BT: "Asia/Thimphu Asia/Thimbu",
  MV: "Indian/Maldives",
  MM: "Asia/Yangon Asia/Rangoon",
  AF: "Asia/Kabul",
  CN: "Asia/Shanghai Asia/Urumqi Asia/Chongqing Asia/Harbin PRC",
  HK: "Asia/Hong_Kong Hongkong",
  MO: "Asia/Macau",
  TW: "Asia/Taipei ROC",
  JP: "Asia/Tokyo Japan",
  KR: "Asia/Seoul ROK",
  KP: "Asia/Pyongyang",
  MN: "Asia/Ulaanbaatar Asia/Hovd Asia/Choibalsan",
  SG: "Asia/Singapore Singapore",
  MY: "Asia/Kuala_Lumpur Asia/Kuching",
  TH: "Asia/Bangkok",
  VN: "Asia/Ho_Chi_Minh Asia/Saigon",
  KH: "Asia/Phnom_Penh",
  LA: "Asia/Vientiane",
  PH: "Asia/Manila",
  ID: "Asia/Jakarta Asia/Pontianak Asia/Makassar Asia/Jayapura",
  BN: "Asia/Brunei",
  TL: "Asia/Dili",
  AE: "Asia/Dubai",
  OM: "Asia/Muscat",
  QA: "Asia/Qatar",
  BH: "Asia/Bahrain",
  KW: "Asia/Kuwait",
  SA: "Asia/Riyadh",
  YE: "Asia/Aden",
  IQ: "Asia/Baghdad",
  IR: "Asia/Tehran Iran",
  IL: "Asia/Jerusalem Asia/Tel_Aviv Israel",
  PS: "Asia/Gaza Asia/Hebron",
  JO: "Asia/Amman",
  LB: "Asia/Beirut",
  SY: "Asia/Damascus",
  TR: "Europe/Istanbul Asia/Istanbul Turkey",
  CY: "Asia/Nicosia Asia/Famagusta Europe/Nicosia",
  GE: "Asia/Tbilisi",
  AM: "Asia/Yerevan",
  AZ: "Asia/Baku",
  KZ: "Asia/Almaty Asia/Qyzylorda Asia/Aqtobe Asia/Aqtau Asia/Atyrau Asia/Oral Asia/Qostanay",
  UZ: "Asia/Tashkent Asia/Samarkand",
  TM: "Asia/Ashgabat",
  TJ: "Asia/Dushanbe",
  KG: "Asia/Bishkek",
  RU: "Europe/Moscow Europe/Kaliningrad Europe/Samara Europe/Volgograd Europe/Saratov Europe/Ulyanovsk Europe/Astrakhan Europe/Kirov Asia/Yekaterinburg Asia/Omsk Asia/Novosibirsk Asia/Barnaul Asia/Tomsk Asia/Novokuznetsk Asia/Krasnoyarsk Asia/Irkutsk Asia/Chita Asia/Yakutsk Asia/Khandyga Asia/Vladivostok Asia/Ust-Nera Asia/Magadan Asia/Sakhalin Asia/Srednekolymsk Asia/Kamchatka Asia/Anadyr",
  GB: "Europe/London GB",
  IE: "Europe/Dublin Eire",
  PT: "Europe/Lisbon Atlantic/Madeira Atlantic/Azores Portugal",
  ES: "Europe/Madrid Africa/Ceuta Atlantic/Canary",
  FR: "Europe/Paris",
  BE: "Europe/Brussels",
  NL: "Europe/Amsterdam",
  LU: "Europe/Luxembourg",
  DE: "Europe/Berlin Europe/Busingen",
  CH: "Europe/Zurich",
  AT: "Europe/Vienna",
  IT: "Europe/Rome",
  MT: "Europe/Malta",
  MC: "Europe/Monaco",
  DK: "Europe/Copenhagen",
  NO: "Europe/Oslo",
  SE: "Europe/Stockholm",
  FI: "Europe/Helsinki",
  IS: "Atlantic/Reykjavik Iceland",
  PL: "Europe/Warsaw Poland",
  CZ: "Europe/Prague",
  SK: "Europe/Bratislava",
  HU: "Europe/Budapest",
  SI: "Europe/Ljubljana",
  HR: "Europe/Zagreb",
  BA: "Europe/Sarajevo",
  RS: "Europe/Belgrade",
  ME: "Europe/Podgorica",
  MK: "Europe/Skopje",
  AL: "Europe/Tirane",
  GR: "Europe/Athens",
  BG: "Europe/Sofia",
  RO: "Europe/Bucharest",
  MD: "Europe/Chisinau",
  UA: "Europe/Kyiv Europe/Kiev Europe/Uzhgorod Europe/Zaporozhye Europe/Simferopol",
  BY: "Europe/Minsk",
  LT: "Europe/Vilnius",
  LV: "Europe/Riga",
  EE: "Europe/Tallinn",
  EG: "Africa/Cairo Egypt",
  LY: "Africa/Tripoli Libya",
  TN: "Africa/Tunis",
  DZ: "Africa/Algiers",
  MA: "Africa/Casablanca Africa/El_Aaiun",
  NG: "Africa/Lagos",
  GH: "Africa/Accra",
  KE: "Africa/Nairobi",
  ET: "Africa/Addis_Ababa",
  TZ: "Africa/Dar_es_Salaam",
  UG: "Africa/Kampala",
  SD: "Africa/Khartoum",
  ZA: "Africa/Johannesburg",
  ZW: "Africa/Harare",
  SN: "Africa/Dakar",
  CI: "Africa/Abidjan",
  CM: "Africa/Douala",
  CD: "Africa/Kinshasa Africa/Lubumbashi",
  AO: "Africa/Luanda",
  MZ: "Africa/Maputo",
  RW: "Africa/Kigali",
  MU: "Indian/Mauritius",
  US: "America/New_York America/Detroit America/Chicago America/Denver America/Phoenix America/Los_Angeles America/Anchorage America/Juneau America/Boise America/Indiana/Indianapolis America/Indianapolis America/Kentucky/Louisville Pacific/Honolulu US/Eastern US/Central US/Mountain US/Pacific US/Alaska US/Hawaii",
  CA: "America/Toronto America/Vancouver America/Edmonton America/Winnipeg America/Halifax America/St_Johns America/Regina America/Montreal",
  MX: "America/Mexico_City America/Cancun America/Merida America/Monterrey America/Chihuahua America/Hermosillo America/Mazatlan America/Tijuana",
  GT: "America/Guatemala",
  CR: "America/Costa_Rica",
  PA: "America/Panama",
  CU: "America/Havana Cuba",
  JM: "America/Jamaica Jamaica",
  DO: "America/Santo_Domingo",
  PR: "America/Puerto_Rico",
  CO: "America/Bogota",
  VE: "America/Caracas",
  EC: "America/Guayaquil Pacific/Galapagos",
  PE: "America/Lima",
  BO: "America/La_Paz",
  CL: "America/Santiago Pacific/Easter",
  AR: "America/Argentina/Buenos_Aires America/Buenos_Aires America/Argentina/Cordoba America/Cordoba America/Argentina/Mendoza",
  UY: "America/Montevideo",
  PY: "America/Asuncion",
  BR: "America/Sao_Paulo America/Manaus America/Fortaleza America/Recife America/Bahia America/Belem America/Cuiaba America/Porto_Velho America/Rio_Branco America/Noronha",
  AU: "Australia/Sydney Australia/Melbourne Australia/Brisbane Australia/Adelaide Australia/Perth Australia/Darwin Australia/Hobart Australia/Canberra Australia/ACT Australia/NSW",
  NZ: "Pacific/Auckland Pacific/Chatham NZ",
  FJ: "Pacific/Fiji",
  PG: "Pacific/Port_Moresby",
};

let lookup: Map<string, string> | null = null;

function zoneCountry(timeZone: string): string | undefined {
  if (!lookup) {
    lookup = new Map();
    for (const [code, zones] of Object.entries(ZONES)) for (const zone of zones.split(" ")) lookup.set(zone, code);
  }
  return lookup.get(timeZone);
}

/**
 * "Asia/Dhaka" gives "Bangladesh". Zones not in the table fall back to the
 * zone's city ("Etc/UTC" gives "UTC"), never a guess from the browser language.
 */
export function countryForTimeZone(timeZone: string): string {
  const code = zoneCountry(timeZone);
  if (code) {
    try {
      const name = new Intl.DisplayNames(["en"], { type: "region" }).of(code);
      if (name) return name;
    } catch {
      // Older browsers: the city below.
    }
  }
  return (timeZone.split("/").pop() ?? timeZone).replace(/_/g, " ");
}
