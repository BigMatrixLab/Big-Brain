import { describe, expect, it } from "vitest";
import { cardReferencesIn } from "./card-references";

describe("cardReferencesIn", () => {
  it("finds each reference once, upper case, in order", () => {
    expect(cardReferencesIn("Fixed SCR-42 and scr-7, then SCR-42 again", "SCR")).toEqual(["SCR-42", "SCR-7"]);
  });

  it("ignores other projects, longer words and a missing number", () => {
    expect(cardReferencesIn("LGR-18 and XSCR-5 and SCR-42a and SCR- and SCR2-4", "SCR")).toEqual([]);
    expect(cardReferencesIn("(SCR-31), SCR-32.", "SCR")).toEqual(["SCR-31", "SCR-32"]);
  });

  it("handles keys with digits and an empty key", () => {
    expect(cardReferencesIn("SCR2-4 and SCR-4", "SCR2")).toEqual(["SCR2-4"]);
    expect(cardReferencesIn("SCR-4", "")).toEqual([]);
  });
});
