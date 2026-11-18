import type { Letterhead } from "../letterhead-types";

/**
 * PLACEHOLDER letterhead for Big-Matrix Solutions. The real one (logo, colours,
 * address, footer) comes from the Solutions brand files (HANDOFF.md, "Still open").
 * Replace the values here; the layout reads only this object.
 */
export const solutionsLetterhead: Letterhead = {
  entityId: "solutions",
  legalName: "Big-Matrix Solutions",
  shortName: "Solutions",
  monogram: "BMS",
  markStyle: "solid",
  tagline: "Software and digital services",
  addressLines: ["Registered address to be confirmed", "Dhaka, Bangladesh"],
  contactLine: "hr@big-matrix.com",
  placeholder: true,
};
