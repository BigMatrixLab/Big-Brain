import { describe, expect, it } from "vitest";
import { emailError, phoneError, recoveryCodeError, triesLeft } from "./forms";
import { safeNextPath, withNext } from "./next-path";
import { confirmPasswordError, isCommonPassword, newPasswordError, passwordRules, passwordStrength } from "./password";
import { groupSecret, recoveryCodesText } from "./recovery-codes";

describe("safeNextPath", () => {
  it("keeps paths inside the app", () => {
    expect(safeNextPath("/projects/board/?id=prj_1")).toBe("/projects/board/?id=prj_1");
  });

  it("falls back for other sites and odd values", () => {
    for (const bad of ["https://evil.test", "//evil.test", "/\\evil.test", "javascript:alert(1)", "", null, "/a\nb"]) {
      expect(safeNextPath(bad)).toBe("/");
    }
  });

  it("never returns to the sign-in pages", () => {
    expect(safeNextPath("/sign-in/verify/")).toBe("/");
    expect(safeNextPath("/invite?token=x")).toBe("/");
  });

  it("adds next only when there is somewhere to go", () => {
    expect(withNext("/sign-in/verify/", "/chat/")).toBe("/sign-in/verify/?next=%2Fchat%2F");
    expect(withNext("/sign-in/verify/", "/")).toBe("/sign-in/verify/");
    expect(withNext("/sign-in/verify/", "https://evil.test")).toBe("/sign-in/verify/");
  });
});

describe("password rules", () => {
  it("needs 12 characters and not a common password", () => {
    expect(passwordRules("short").map((r) => r.met)).toEqual([false, true]);
    expect(passwordRules("password1234").map((r) => r.met)).toEqual([true, false]);
    expect(passwordRules("violet tractor cloud").every((r) => r.met)).toBe(true);
  });

  it("spots common and patterned passwords", () => {
    expect(isCommonPassword("Password123!")).toBe(true);
    expect(isCommonPassword("aaaaaaaaaaaa")).toBe(true);
    expect(isCommonPassword("123456789012")).toBe(true);
    expect(isCommonPassword("violet tractor cloud")).toBe(false);
  });

  it("rates strength with a word as well as bars", () => {
    expect(passwordStrength("")).toMatchObject({ score: 0, label: "" });
    expect(passwordStrength("short")).toMatchObject({ score: 1, label: "Too short" });
    expect(passwordStrength("abcdefghjkmn")).toMatchObject({ score: 2, label: "Fair" });
    expect(passwordStrength("violet tractor c")).toMatchObject({ score: 3, label: "Good" });
    expect(passwordStrength("Violet tractor cloud 42")).toMatchObject({ score: 4, label: "Strong" });
  });

  it("says how to fix a new password and its confirmation", () => {
    expect(newPasswordError("")).toBe("Enter a new password.");
    expect(newPasswordError("short")).toMatch(/at least 12 characters/);
    expect(newPasswordError("violet tractor cloud")).toBeUndefined();
    expect(confirmPasswordError("violet tractor cloud", "")).toBe("Type the new password again.");
    expect(confirmPasswordError("violet tractor cloud", "violet tractor")).toMatch(/do not match/);
    expect(confirmPasswordError("violet tractor cloud", "violet tractor cloud")).toBeUndefined();
  });
});

describe("form checks", () => {
  it("checks emails", () => {
    expect(emailError("")).toBe("Enter your work email.");
    expect(emailError("ayesha")).toMatch(/name@big-matrix.com/);
    expect(emailError(" ayesha@big-matrix.com ")).toBeUndefined();
  });

  it("allows an empty phone but checks a typed one", () => {
    expect(phoneError("")).toBeUndefined();
    expect(phoneError("+880 1712 345678")).toBeUndefined();
    expect(phoneError("12ab")).toMatch(/\+880/);
  });

  it("checks recovery code shape", () => {
    expect(recoveryCodeError("abcd efgh")).toBeUndefined();
    expect(recoveryCodeError("ABCD-EFG")).toMatch(/8 letters/);
  });

  it("counts tries", () => {
    expect(triesLeft(1)).toBe("1 try left");
    expect(triesLeft(3)).toBe("3 tries left");
  });
});

describe("recovery codes file", () => {
  it("lists every code with the account and date", () => {
    const text = recoveryCodesText(["AAAA-BBBB", "CCCC-DDDD"], "ayesha@big-matrix.com", new Date("2026-11-18T04:30:00Z"));
    expect(text).toContain("Account: ayesha@big-matrix.com");
    expect(text).toContain("Created: Wed 18 Nov 2026");
    expect(text).toContain(" 1. AAAA-BBBB");
    expect(text).toContain(" 2. CCCC-DDDD");
  });

  it("groups the secret in fours", () => {
    expect(groupSecret("JBSWY3DPEHPK3PXP")).toBe("JBSW Y3DP EHPK 3PXP");
  });
});
