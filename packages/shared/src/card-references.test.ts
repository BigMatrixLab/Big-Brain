import { describe, expect, it } from "vitest";
import { cardReferencesIn, excerptAround, findReference } from "./card-references";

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

describe("findReference and excerptAround", () => {
  it("finds whole references only", () => {
    expect(findReference("see (SCR-46).", "SCR-46")).toEqual({ index: 5, length: 6 });
    expect(findReference("SCR-460", "SCR-46")).toBeNull();
    expect(findReference("XSCR-46 and SCR-4", "SCR-46")).toBeNull();
  });

  it("cuts a long text to one line around the match", () => {
    const text = `${"a ".repeat(100)}\nSCR-46 is fixed\n${"b ".repeat(100)}`;
    const at = findReference(text, "SCR-46")!;
    const excerpt = excerptAround(text, at.index, at.length);
    expect(excerpt).toContain("SCR-46 is fixed");
    expect(excerpt).not.toContain("\n");
    expect(excerpt.length).toBeLessThanOrEqual(146);
    expect(excerptAround("short  text\nhere", 0, 5)).toBe("short text here");
  });
});
