import { describe, expect, it } from "vitest";
import { confirmProblem, newPasswordProblem, passwordStrength } from "./password";
import { parseSection } from "./sections";
import { themePreviewSrc } from "./theme-previews";

describe("settings sections", () => {
  it("reads known tabs and rejects others", () => {
    expect(parseSection("appearance")).toBe("appearance");
    expect(parseSection("calendar")).toBe("calendar");
    expect(parseSection("billing")).toBeNull();
    expect(parseSection(null)).toBeNull();
  });
});

describe("password checks", () => {
  it("asks for 12 characters and a change", () => {
    expect(newPasswordProblem("")).toMatch(/new password/);
    expect(newPasswordProblem("short")).toMatch(/12 characters/);
    expect(newPasswordProblem("rain on the tin roof", "rain on the tin roof")).toMatch(/different/);
    expect(newPasswordProblem("rain on the tin roof", "old one")).toBeUndefined();
  });

  it("checks the confirmation", () => {
    expect(confirmProblem("", "abc")).toMatch(/again/);
    expect(confirmProblem("abd", "abc")).toMatch(/do not match/);
    expect(confirmProblem("abc", "abc")).toBeUndefined();
  });

  it("rates strength roughly", () => {
    expect(passwordStrength("short")).toBe("weak");
    expect(passwordStrength("abcdefghijkl")).toBe("fair");
    expect(passwordStrength("Rain on the tin roof 7")).toBe("strong");
  });
});

describe("theme previews", () => {
  it("are SVG data URLs", () => {
    expect(themePreviewSrc("standard")).toMatch(/^data:image\/svg\+xml,/);
    expect(decodeURIComponent(themePreviewSrc("fui"))).toContain("<svg");
  });
});
