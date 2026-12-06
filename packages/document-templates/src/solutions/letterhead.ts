import type { Letterhead } from "../letterhead-types";
import { DOCUMENT_ASSETS } from "../paper";

/** Big-Matrix Solutions, from the company letterhead (Big-Matrix-Solutions repo, scripts/legal_letterhead.py). */
export const solutionsLetterhead: Letterhead = {
  entityId: "solutions",
  legalName: "Big-Matrix Solutions Ltd.",
  shortName: "Company",
  monogram: "BMS",
  markStyle: "solid",
  logo: { src: `${DOCUMENT_ASSETS}/solutions-logo.svg`, alt: "Big-Matrix Solutions" },
  addressLines: ["Section# 11, Block# A, Mainroad# 3,", "Plot# 10, Pallabi, Mirpur, Dhaka - 1216"],
  phone: "+880 1339 870730",
  email: "contact@big-matrix.com",
  web: "big-matrix.com",
  footerName: "Big-Matrix Solutions Ltd.",
  accent: "#ec362e",
  bandDark: "#0d0f12",
};
