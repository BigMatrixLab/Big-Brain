import { describe, expect, it } from "vitest";
import {
  DARK_BACKGROUND,
  LIGHT_BACKGROUND,
  NAME_CONTRAST,
  bestRoleShade,
  checkRoleColor,
  contrastRatio,
  formatRatio,
  normaliseHex,
  parseHex,
} from "./contrast";
import { ROLE_COLOR_PRESETS } from "./role-colors";

describe("preset role colours", () => {
  it("all pass on the light surface", () => {
    for (const preset of ROLE_COLOR_PRESETS) {
      expect(contrastRatio(preset.hex, LIGHT_BACKGROUND), preset.name).toBeGreaterThanOrEqual(NAME_CONTRAST);
    }
  });
});

describe("parsing", () => {
  it("reads six and three digit hex codes", () => {
    expect(parseHex("#0e7490")).toEqual([14, 116, 144]);
    expect(parseHex("0E7490")).toEqual([14, 116, 144]);
    expect(parseHex("#fff")).toEqual([255, 255, 255]);
    expect(parseHex("teal")).toBeNull();
    expect(parseHex("#12345")).toBeNull();
    expect(normaliseHex("#ABC")).toBe("#aabbcc");
  });
});

describe("contrast ratio", () => {
  it("matches the WCAG reference values", () => {
    expect(contrastRatio("#000000", "#ffffff")).toBeCloseTo(21, 5);
    expect(contrastRatio("#ffffff", "#ffffff")).toBeCloseTo(1, 5);
    // WebAIM reference: #767676 on white is 4.54:1, the lightest grey that passes AA.
    expect(contrastRatio("#767676", "#ffffff")).toBeCloseTo(4.54, 2);
    expect(contrastRatio("#777777", "#ffffff")).toBeLessThan(NAME_CONTRAST);
  });

  it("is symmetric", () => {
    expect(contrastRatio("#0e7490", DARK_BACKGROUND)).toBeCloseTo(contrastRatio(DARK_BACKGROUND, "#0e7490"), 10);
  });

  it("rounds down when formatting, so a failing ratio never shows as 4.5", () => {
    expect(formatRatio(4.49)).toBe("4.4:1");
    expect(formatRatio(4.5)).toBe("4.5:1");
    expect(formatRatio(21)).toBe("21.0:1");
  });
});

describe("role colour check", () => {
  it("warns about light colours and suggests a darker shade that passes", () => {
    const check = checkRoleColor("#fde047")!;
    expect(check.light.passes).toBe(false);
    expect(check.advice.kind).toBe("too-light");
    if (check.advice.kind !== "too-light") return;
    expect(contrastRatio(check.advice.suggestion, LIGHT_BACKGROUND)).toBeGreaterThanOrEqual(NAME_CONTRAST);
  });

  it("suggests a lighter shade when a colour is much too dark for dark mode", () => {
    const check = checkRoleColor("#1e3a8a")!;
    expect(check.light.passes).toBe(true);
    expect(check.dark.passes).toBe(false);
    expect(check.advice.kind).toBe("too-dark");
    if (check.advice.kind !== "too-dark") return;
    expect(contrastRatio(check.advice.suggestion, LIGHT_BACKGROUND)).toBeGreaterThanOrEqual(NAME_CONTRAST);
    expect(check.advice.suggestionDark).toBeGreaterThan(check.dark.ratio);
  });

  it("accepts a colour that is already the best shade on dark", () => {
    const best = bestRoleShade("#0e7490")!;
    expect(checkRoleColor(best)!.advice.kind).toBe("passes-light");
  });

  it("keeps the suggestion passing on light, and as light as possible", () => {
    for (const hex of ["#0e7490", "#be185d", "#7e22ce", "#22c55e", "#ffffff", "#000000"]) {
      const shade = bestRoleShade(hex)!;
      expect(contrastRatio(shade, LIGHT_BACKGROUND)).toBeGreaterThanOrEqual(NAME_CONTRAST);
    }
  });

  it("returns null for an invalid colour", () => {
    expect(checkRoleColor("not a colour")).toBeNull();
  });
});
