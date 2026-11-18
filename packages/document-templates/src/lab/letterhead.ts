import type { Letterhead } from "../letterhead-types";

/**
 * PLACEHOLDER letterhead for Big-Matrix R&D Lab. The real one (logo, colours,
 * address, footer) comes from the Lab brand files (HANDOFF.md, "Still open").
 * Replace the values here; the layout reads only this object.
 */
export const labLetterhead: Letterhead = {
  entityId: "lab",
  legalName: "Big-Matrix R&D Lab",
  shortName: "Lab",
  monogram: "BML",
  markStyle: "outline",
  tagline: "Research and development",
  addressLines: ["Registered address to be confirmed", "Dhaka, Bangladesh"],
  contactLine: "lab@big-matrix.com",
  placeholder: true,
};
