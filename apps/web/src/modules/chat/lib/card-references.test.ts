import { describe, expect, it } from "vitest";
import { referenceCandidates } from "./card-references";

describe("referenceCandidates", () => {
  it("finds whole references once, in upper case", () => {
    expect(referenceCandidates("see scr-42 and SCR-42, then LED-7.")).toEqual(["SCR-42", "LED-7"]);
  });

  it("ignores references inside longer words and plain numbers", () => {
    expect(referenceCandidates("XSCR-5a, 2026-11-20, covid-19x, a-1")).toEqual([]);
  });
});
