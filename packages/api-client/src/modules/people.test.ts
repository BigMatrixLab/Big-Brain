import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createApiClient } from "../client";
import { resetMockSettings, setMockSettings } from "../mock/scenario";
import { resetAuditMock } from "./audit";
import { MOCK_WRONG_PASSWORD, resetPeopleMock } from "./people";

const api = createApiClient({ mode: "mock" });

const MEMBER = "usr_misbah";
const ADMIN = "usr_farhan";
const SUPERADMIN = "usr_tanvir";

function as(viewerId: string) {
  setMockSettings({ scenario: "normal", delayMs: 0, viewerId });
}

beforeEach(() => {
  resetPeopleMock();
  resetAuditMock();
  as(SUPERADMIN);
});

afterEach(() => resetMockSettings());

describe("people directory", () => {
  it("keeps the directory open to everyone", async () => {
    as(MEMBER);
    const people = await api.people.list();
    expect(people.length).toBeGreaterThan(5);
    await expect(api.people.me()).resolves.toMatchObject({ id: MEMBER });
    await expect(api.people.roles()).resolves.toEqual(expect.arrayContaining([expect.objectContaining({ name: "CEO" })]));
  });

  it("lets Admins read accounts but not change them", async () => {
    as(ADMIN);
    const accounts = await api.people.accounts();
    expect(accounts.some((p) => p.id === "usr_ruma" && p.status === "invited")).toBe(true);
    await expect(api.people.setLevel("usr_misbah", "admin")).rejects.toMatchObject({ code: "forbidden" });
    await expect(api.people.invite({ name: "Test", email: "test@big-matrix.com", roleId: "role_designer", level: "member", entityIds: ["lab"] })).rejects.toMatchObject({ code: "forbidden" });
    await expect(api.people.deactivate("usr_misbah")).rejects.toMatchObject({ code: "forbidden" });
    await expect(api.people.createRole({ name: "Analyst", color: "#1d4ed8", defaultLevel: "member" })).rejects.toMatchObject({ code: "forbidden" });
  });

  it("refuses the account list to Members", async () => {
    as(MEMBER);
    await expect(api.people.accounts()).rejects.toMatchObject({ code: "forbidden", status: 403 });
    await expect(api.people.account("usr_farhan")).rejects.toMatchObject({ code: "forbidden" });
    await expect(api.people.resetPassword("usr_farhan")).rejects.toMatchObject({ code: "forbidden" });
    await expect(api.people.sessions("usr_farhan")).rejects.toMatchObject({ code: "forbidden" });
  });

  it("filters accounts", async () => {
    const lab = await api.people.accounts({ entityId: "lab", level: "member" });
    expect(lab.length).toBeGreaterThan(0);
    expect(lab.every((p) => p.entityIds.includes("lab") && p.level === "member")).toBe(true);
    const search = await api.people.accounts({ q: "nadia" });
    expect(search.map((p) => p.id)).toEqual(["usr_nadia"]);
  });
});

describe("last Superadmin rule", () => {
  it("allows demoting a Superadmin while another one remains", async () => {
    await expect(api.people.setLevel("usr_monir", "admin")).resolves.toMatchObject({ level: "admin" });
  });

  it("refuses to demote or deactivate the last Superadmin", async () => {
    await api.people.setLevel("usr_monir", "admin");
    await expect(api.people.setLevel(SUPERADMIN, "admin")).rejects.toMatchObject({ code: "conflict", status: 409 });
    as("usr_monir");
    // Monir is an Admin now, so he may not try at all.
    await expect(api.people.deactivate(SUPERADMIN)).rejects.toMatchObject({ code: "forbidden" });
  });

  it("does not count deactivated Superadmins", async () => {
    await api.people.setLevel("usr_farhan", "superadmin");
    as("usr_farhan");
    await api.people.deactivate("usr_monir");
    await expect(api.people.deactivate(SUPERADMIN)).resolves.toMatchObject({ status: "deactivated" });
    await expect(api.people.setLevel("usr_farhan", "member")).rejects.toMatchObject({ code: "conflict" });
  });

  it("never lets a Superadmin deactivate themselves", async () => {
    await expect(api.people.deactivate(SUPERADMIN)).rejects.toMatchObject({ code: "conflict" });
  });

  it("deletes a person: Superadmins only, not yourself, gone from the list, one audit line", async () => {
    as("usr_misbah");
    await expect(api.people.deletePerson("usr_nadia")).rejects.toMatchObject({ code: "forbidden" });
    as(SUPERADMIN);
    await expect(api.people.deletePerson(SUPERADMIN)).rejects.toMatchObject({ code: "conflict" });
    await expect(api.people.deletePerson("usr_misbah")).resolves.toBeUndefined();
    expect((await api.people.accounts()).some((p) => p.id === "usr_misbah")).toBe(false);
    await expect(api.people.account("usr_misbah")).rejects.toMatchObject({ code: "not_found" });
    const lines = (await api.audit.list({ action: "person.deleted" })).items;
    expect(lines).toHaveLength(1);
    expect(lines[0]?.target).toMatchObject({ id: "usr_misbah", label: "Deleted user" });
  });
});

describe("Superadmin actions write the audit log", () => {
  it("records role and level changes", async () => {
    await api.people.setRole("usr_misbah", "role_designer");
    await api.people.setLevel("usr_misbah", "admin");
    const page = await api.audit.list({ personId: "usr_misbah" });
    expect(page.items.slice(0, 2).map((e) => e.action)).toEqual(["person.level_changed", "person.role_changed"]);
    expect(page.items[0]).toMatchObject({ actor: { id: SUPERADMIN }, details: expect.stringContaining("Member to Admin") });
  });

  it("invites, then withdraws the invite as Undo", async () => {
    const person = await api.people.invite({ name: "Sumaiya Islam", email: "sumaiya@big-matrix.com", roleId: "role_researcher", level: "member", entityIds: ["lab"] });
    expect(person.status).toBe("invited");
    await expect(api.people.invite({ name: "Again", email: "SUMAIYA@big-matrix.com", roleId: "role_researcher", level: "member", entityIds: ["lab"] })).rejects.toMatchObject({ code: "conflict" });
    await api.people.revokeInvite(person.id);
    await expect(api.people.account(person.id)).rejects.toMatchObject({ code: "not_found" });
    const actions = (await api.audit.list({ personId: person.id })).items.map((e) => e.action);
    expect(actions).toEqual(["person.invite_revoked", "person.invited"]);
  });

  it("deactivates without deleting, ends sessions, and reactivates", async () => {
    expect((await api.people.sessions("usr_farhan")).length).toBe(2);
    const off = await api.people.deactivate("usr_farhan");
    expect(off.status).toBe("deactivated");
    await expect(api.people.sessions("usr_farhan")).resolves.toEqual([]);
    await expect(api.people.account("usr_farhan")).resolves.toMatchObject({ status: "deactivated" });
    await expect(api.people.reactivate("usr_farhan")).resolves.toMatchObject({ status: "active" });
  });

  it("emails a temporary password without returning it", async () => {
    const result = await api.people.resetPassword("usr_misbah");
    expect(result).toEqual({ emailedTo: "misbah@big-matrix.com" });
    await expect(api.people.resetPassword("usr_ruma")).rejects.toMatchObject({ code: "conflict" });
    const [entry] = (await api.audit.list({ action: "person.password_reset", personId: "usr_misbah" })).items;
    expect(entry?.details).toContain("Temporary password emailed");
  });

  it("resets 2FA", async () => {
    await expect(api.people.resetTwoFactor("usr_farhan")).resolves.toMatchObject({ twoFactorEnabled: false });
    await expect(api.people.resetTwoFactor("usr_farhan")).rejects.toMatchObject({ code: "conflict" });
  });
});

describe("own settings", () => {
  it("lets only a Superadmin change their own email", async () => {
    as(MEMBER);
    await expect(api.people.changeEmail("x@big-matrix.com")).rejects.toMatchObject({ code: "forbidden" });
    as(ADMIN);
    await expect(api.people.changeEmail("x@big-matrix.com")).rejects.toMatchObject({ code: "forbidden" });
    as(SUPERADMIN);
    await expect(api.people.changeEmail("not an email")).rejects.toMatchObject({ code: "invalid_input" });
    const other = (await api.people.get(ADMIN)).email;
    await expect(api.people.changeEmail(other)).rejects.toMatchObject({ code: "conflict" });
    await expect(api.people.changeEmail("  New.Name@Big-Matrix.com ")).resolves.toMatchObject({ email: "new.name@big-matrix.com" });
    await expect(api.people.me()).resolves.toMatchObject({ email: "new.name@big-matrix.com" });
  });

  it("updates the profile and validates input", async () => {
    as(MEMBER);
    await expect(api.people.updateProfile({ name: "  Misbah   Khan ", title: "Developer" })).resolves.toMatchObject({ name: "Misbah Khan", title: "Developer" });
    await expect(api.people.updateProfile({ name: " " })).rejects.toMatchObject({ code: "invalid_input" });
    await expect(api.people.updateProfile({ phone: "call me" })).rejects.toMatchObject({ code: "invalid_input" });
    await expect(api.people.me()).resolves.toMatchObject({ title: "Developer" });
  });

  it("lists own sessions with the current one first, and protects it", async () => {
    as(MEMBER);
    const sessions = await api.people.sessions();
    expect(sessions[0]?.current).toBe(true);
    await expect(api.people.revokeSession(sessions[0]!.id)).rejects.toMatchObject({ code: "conflict" });
    await expect(api.people.revokeOtherSessions()).resolves.toBe(1);
    await expect(api.people.sessions()).resolves.toHaveLength(1);
  });

  it("refuses to sign out someone else's session unless Superadmin", async () => {
    as(MEMBER);
    await expect(api.people.revokeSession("ses_farhan_2")).rejects.toMatchObject({ code: "forbidden" });
    as(SUPERADMIN);
    await api.people.revokeSession("ses_farhan_2");
    const [entry] = (await api.audit.list({ action: "session.revoked" })).items;
    expect(entry).toMatchObject({ target: { id: "usr_farhan" } });
  });

  it("changes notification preferences, but not fixed ones", async () => {
    as(MEMBER);
    const rows = await api.people.notificationPrefs();
    expect(rows.some((r) => r.event === "expense_submitted")).toBe(false);
    const after = await api.people.setNotificationPrefs([{ event: "cards", channel: "push", enabled: false }]);
    expect(after.find((r) => r.event === "cards")?.push.state).toBe("off");
    await expect(api.people.setNotificationPrefs([{ event: "new_device_sign_in", channel: "email", enabled: false }])).rejects.toMatchObject({ code: "invalid_input" });
    await expect(api.people.setNotificationPrefs([{ event: "messages", channel: "email", enabled: true }])).rejects.toMatchObject({ code: "invalid_input" });
  });

  it("saves appearance to the profile", async () => {
    as(MEMBER);
    await api.people.saveAppearance({ theme: "fui", mode: "dark", sounds: true });
    await expect(api.people.appearance()).resolves.toEqual({ theme: "fui", mode: "dark", accent: { standard: "green", fui: "green" }, sounds: true });
    await api.people.saveAppearance({ theme: "fui", mode: "dark", accent: { standard: "blue", fui: "magenta" }, sounds: true });
    await expect(api.people.appearance()).resolves.toMatchObject({ accent: { standard: "blue", fui: "magenta" } });
  });

  it("checks password changes made through auth and shows them in the security summary", async () => {
    as(MEMBER);
    await expect(api.auth.changePassword({ current: MOCK_WRONG_PASSWORD, next: "a long enough sentence" })).rejects.toMatchObject({
      code: "invalid_input",
      details: { current: expect.any(String) },
    });
    await expect(api.auth.changePassword({ current: "old one", next: "short" })).rejects.toMatchObject({ code: "invalid_input", details: { next: expect.any(String) } });
    await expect(api.auth.changePassword({ current: "old one", next: "bigbrain1234" })).rejects.toMatchObject({ code: "invalid_input" });
    const before = (await api.people.security()).passwordChangedAt;
    await expect(api.auth.changePassword({ current: "old one", next: "rain on the tin roof" })).resolves.toBeUndefined();
    expect((await api.people.security()).passwordChangedAt).not.toBe(before);
  });

  it("regenerates recovery codes through auth only with 2FA on", async () => {
    as(ADMIN);
    const codes = await api.auth.regenerateRecoveryCodes();
    expect(codes).toHaveLength(10);
    expect(new Set(codes).size).toBe(10);
    await expect(api.people.security()).resolves.toMatchObject({ recoveryCodesLeft: 10 });
    as(MEMBER);
    await expect(api.auth.regenerateRecoveryCodes()).rejects.toMatchObject({ code: "conflict" });
  });
});

describe("roles", () => {
  it("creates and edits roles, and renames them on people", async () => {
    const role = await api.people.createRole({ name: "Data Analyst", color: "#0F766E", defaultLevel: "member" });
    expect(role).toMatchObject({ name: "Data Analyst", color: "#0f766e", peopleCount: 0 });
    await expect(api.people.createRole({ name: "data analyst", color: "#0f766e", defaultLevel: "member" })).rejects.toMatchObject({ code: "conflict" });
    await expect(api.people.createRole({ name: "Bad colour", color: "teal", defaultLevel: "member" })).rejects.toMatchObject({ code: "invalid_input" });
    await api.people.updateRole("role_designer", { name: "Product Designer", color: "#c2410c", defaultLevel: "member" });
    await expect(api.people.account("usr_karim")).resolves.toMatchObject({ role: { name: "Product Designer" } });
  });
});

describe("scenarios", () => {
  it("returns empty account and session lists in the empty scenario", async () => {
    setMockSettings({ scenario: "empty", delayMs: 0, viewerId: SUPERADMIN });
    await expect(api.people.accounts()).resolves.toEqual([]);
    await expect(api.people.sessions()).resolves.toEqual([]);
    await expect(api.people.roles()).resolves.toEqual([]);
  });

  it("fails reads and writes in the error scenario", async () => {
    setMockSettings({ scenario: "error", delayMs: 0, viewerId: SUPERADMIN });
    await expect(api.people.accounts()).rejects.toMatchObject({ code: "server_error" });
    await expect(api.people.deactivate("usr_misbah")).rejects.toMatchObject({ code: "server_error" });
  });
});
