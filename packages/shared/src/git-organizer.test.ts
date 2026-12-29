import { describe, expect, it } from "vitest";
import { canUseGitOrganizer } from "./git-organizer";

describe("canUseGitOrganizer", () => {
  it("is on for Admins and Superadmins and off for Members until a Superadmin chooses", () => {
    expect(canUseGitOrganizer("member", null)).toBe(false);
    expect(canUseGitOrganizer("admin", undefined)).toBe(true);
    expect(canUseGitOrganizer("superadmin", null)).toBe(true);
  });
  it("follows the Superadmin's choice at every level", () => {
    expect(canUseGitOrganizer("member", true)).toBe(true);
    expect(canUseGitOrganizer("admin", false)).toBe(false);
    expect(canUseGitOrganizer("superadmin", false)).toBe(false);
  });
});
