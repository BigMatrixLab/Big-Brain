import type { Letterhead } from "../letterhead-types";
import { DOCUMENT_ASSETS } from "../paper";

/**
 * Big-Matrix R&D Lab. Same layout as the company letterhead, in Lab Blue, with the lab's
 * address and phone from lab.big-matrix.com. The NSU seal sits in the footer, never near the logo.
 */
export const labLetterhead: Letterhead = {
  entityId: "lab",
  legalName: "Big-Matrix R&D Lab",
  shortName: "Lab",
  monogram: "BML",
  markStyle: "outline",
  logo: { src: `${DOCUMENT_ASSETS}/lab-logo.png`, alt: "Big-Matrix Research and Development Lab" },
  addressLines: ["SAC-1025, North South University,", "Bashundhara, Dhaka-1229, Bangladesh"],
  phone: "+880-2-55668200 (Ext: 6212)",
  email: "lab@big-matrix.com",
  web: "lab.big-matrix.com",
  footerName: "Big-Matrix R&D Lab · North South University",
  accent: "#1c75b9",
  bandDark: "#101113",
  partnerSeal: { src: `${DOCUMENT_ASSETS}/nsu-seal.png`, alt: "North South University" },
};
