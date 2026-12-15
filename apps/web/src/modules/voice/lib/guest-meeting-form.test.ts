import { describe, expect, it } from "vitest";
import { absoluteLink, draftErrors, draftToInput, emptyDraft, generatePassword, inviteText, parseEmails, passwordError } from "./guest-meeting-form";

const NOW = Date.parse("2026-12-15T05:00:00Z");

describe("guest meeting form", () => {
  it("generates a readable password", () => {
    expect(generatePassword()).toMatch(/^[a-z2-9]{4}-[a-z2-9]{4}$/);
    expect(generatePassword()).not.toMatch(/[01lio]/);
  });

  it("needs a title and a usable password", () => {
    const d = { ...emptyDraft("abcd-efgh"), title: "  " };
    expect(draftErrors(d).title).toMatch(/title/);
    expect(draftErrors({ ...emptyDraft("ab"), title: "Call" }).password).toMatch(/at least 4/);
    expect(draftErrors({ ...emptyDraft("ab"), title: "Call", hasPassword: false })).toEqual({});
  });

  it("is valid with no times at all", () => {
    expect(draftErrors({ ...emptyDraft("abcd-efgh"), title: "Call" }, NOW)).toEqual({});
  });

  it("asks for every time field once times are on, and checks order and the past", () => {
    const base = { ...emptyDraft("abcd-efgh"), title: "Call", timed: true };
    expect(Object.keys(draftErrors(base, NOW)).sort()).toEqual(["endDate", "endTime", "startDate", "startTime"]);
    const past = { ...base, startDate: "2026-12-14", startTime: "10:00", endDate: "2026-12-14", endTime: "11:00" };
    expect(draftErrors(past, NOW).endTime).toMatch(/already passed/);
    const backwards = { ...base, startDate: "2026-12-16", startTime: "11:00", endDate: "2026-12-16", endTime: "10:00" };
    expect(draftErrors(backwards, NOW).endTime).toMatch(/after the start/);
    const fine = { ...base, startDate: "2026-12-16", startTime: "10:00", endDate: "2026-12-16", endTime: "11:00" };
    expect(draftErrors(fine, NOW)).toEqual({});
  });

  it("sends Dhaka times as instants and the right access mode", () => {
    const d = { ...emptyDraft("abcd-efgh"), title: " Roadmap ", timed: true, startDate: "2026-12-16", startTime: "10:00", endDate: "2026-12-16", endTime: "11:00", anyone: false };
    const input = draftToInput(d);
    expect(input.title).toBe("Roadmap");
    expect(input.startsAt).toBe(Date.parse("2026-12-16T04:00:00Z"));
    expect(input.endsAt).toBe(Date.parse("2026-12-16T05:00:00Z"));
    expect(input.accessMode).toBe("approval");
    expect(input.password).toBe("abcd-efgh");
    expect(draftToInput({ ...d, timed: false, hasPassword: false })).toMatchObject({ startsAt: null, endsAt: null, password: null });
  });

  it("builds an absolute link and an invite without a password line when there is none", () => {
    expect(absoluteLink("/join/?c=abc", "https://ops.example")).toBe("https://ops.example/join/?c=abc");
    expect(absoluteLink("https://x.test/join/?c=abc", "https://ops.example")).toBe("https://x.test/join/?c=abc");
    const meeting = { title: "Roadmap", hostName: "Misbah Khan", startsAt: null, endsAt: null, password: null, accessMode: "anyone" as const };
    expect(inviteText(meeting, "https://x.test/j")).toBe('Misbah Khan invited you to "Roadmap".\n\nJoin: https://x.test/j');
    expect(inviteText({ ...meeting, password: "abcd-efgh", accessMode: "approval" }, "https://x.test/j")).toContain("Password: abcd-efgh");
  });
});


describe("parseEmails and passwordError", () => {
  it("splits, lowercases and drops repeats, and keeps bad addresses apart", () => {
    expect(parseEmails("A@x.com, b@y.org;\n a@X.com nope")).toEqual({ valid: ["a@x.com", "b@y.org"], invalid: ["nope"] });
    expect(parseEmails("  ")).toEqual({ valid: [], invalid: [] });
  });
  it("checks the password length", () => {
    expect(passwordError("abc")).toBeDefined();
    expect(passwordError("abcd")).toBeUndefined();
    expect(passwordError("x".repeat(65))).toBeDefined();
  });
});
