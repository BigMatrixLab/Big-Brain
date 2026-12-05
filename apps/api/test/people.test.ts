import { schema } from "@big-brain/db";
import type { AccountSession, NotificationPrefRow, Person, PersonAccount, RoleSummary } from "@big-brain/types";
import { eq } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { seed as peopleSeed } from "../src/modules/people/seed";
import { call, db, seedModule, seedPeople, sessionFor } from "./helpers";

interface ErrorBody {
  error: { code: string; message: string; details: Record<string, unknown> };
}

beforeAll(async () => {
  await seedPeople();
  await seedModule(peopleSeed);
});

const body = async <T>(res: Response): Promise<T> => (await res.json()) as T;
const errorOf = async (res: Response) => (await body<ErrorBody>(res)).error;
const auditActions = async () => (await db().select().from(schema.auditLog).all()).map((a) => a.action);

describe("own profile and settings", () => {
  it("returns the signed-in person", async () => {
    const me = await body<Person>(await call("GET", "/api/v1/me", { as: "usr_misbah" }));
    expect(me).toMatchObject({ id: "usr_misbah", level: "member", entityIds: ["solutions"], role: { id: "role_software_developer" }, twoFactorEnabled: false });
    expect((await call("GET", "/api/v1/me")).status).toBe(401);
  });

  it("updates the profile and names the field that is wrong", async () => {
    const cookie = await sessionFor("usr_misbah");
    const ok = await body<Person>(await call("PATCH", "/api/v1/me", { cookie, body: { name: "  Misbah   K. Khan ", phone: "+880 1712 345678", title: "Developer" } }));
    expect(ok).toMatchObject({ name: "Misbah K. Khan", phone: "+880 1712 345678", title: "Developer" });
    const badPhone = await call("PATCH", "/api/v1/me", { cookie, body: { phone: "call me" } });
    expect(badPhone.status).toBe(400);
    expect((await errorOf(badPhone)).details).toMatchObject({ field: "phone" });
    expect((await errorOf(await call("PATCH", "/api/v1/me", { cookie, body: { name: "  " } }))).details).toMatchObject({ field: "name" });
    const cleared = await body<Person>(await call("PATCH", "/api/v1/me", { cookie, body: { phone: "" } }));
    expect(cleared.phone).toBeUndefined();
  });

  it("saves appearance", async () => {
    const cookie = await sessionFor("usr_karim");
    const defaults = { standard: "amber", fui: "green" };
    expect(await body(await call("GET", "/api/v1/me/appearance", { cookie }))).toEqual({ theme: "standard", mode: "auto", accent: defaults, sounds: false });
    // An older client without the accent keeps the saved one.
    const saved = await body(await call("PUT", "/api/v1/me/appearance", { cookie, body: { theme: "fui", mode: "dark", sounds: true } }));
    expect(saved).toEqual({ theme: "fui", mode: "dark", accent: defaults, sounds: true });
    const accent = { standard: "violet", fui: "cyan" };
    expect(await body(await call("PUT", "/api/v1/me/appearance", { cookie, body: { theme: "fui", mode: "dark", accent, sounds: true } }))).toEqual({ theme: "fui", mode: "dark", accent, sounds: true });
    expect(await body(await call("GET", "/api/v1/me/appearance", { cookie }))).toEqual({ theme: "fui", mode: "dark", accent, sounds: true });
    expect((await call("PUT", "/api/v1/me/appearance", { cookie, body: { theme: "neon", mode: "dark", sounds: true } })).status).toBe(400);
    expect((await call("PUT", "/api/v1/me/appearance", { cookie, body: { theme: "fui", mode: "dark", accent: { standard: "amber", fui: "neon" }, sounds: true } })).status).toBe(400);
  });

  it("summarises security", async () => {
    expect(await body(await call("GET", "/api/v1/me/security", { as: "usr_farhan" }))).toMatchObject({
      twoFactorEnabled: true,
      twoFactorRequired: true,
      methods: ["app", "email"],
      recoveryCodesLeft: 10,
    });
    expect(await body(await call("GET", "/api/v1/me/security", { as: "usr_imran" }))).toMatchObject({ twoFactorEnabled: false, twoFactorRequired: false, methods: [], recoveryCodesLeft: 0 });
  });

  it("shows the notification rows that apply and keeps fixed ones fixed", async () => {
    const cookie = await sessionFor("usr_nadia");
    const rows = await body<NotificationPrefRow[]>(await call("GET", "/api/v1/me/notification-preferences", { cookie }));
    expect(rows).toHaveLength(10);
    expect(rows.find((r) => r.event === "logbook_missing")).toMatchObject({ inApp: { state: "always", note: "Shown at sign-in" }, push: { state: "unavailable" } });
    expect(rows.find((r) => r.event === "new_device_sign_in")?.email).toEqual({ state: "always", note: "Kept on for security" });
    expect(rows.find((r) => r.event === "messages")).toMatchObject({ label: "Messages and mentions", email: { state: "unavailable" } });
    // Superadmins also see expense, reset and document expiry rows; the CEO has no Log Book.
    expect(await body<NotificationPrefRow[]>(await call("GET", "/api/v1/me/notification-preferences", { as: "usr_tanvir" }))).toHaveLength(13);
    expect(await body<NotificationPrefRow[]>(await call("GET", "/api/v1/me/notification-preferences", { as: "usr_monir" }))).toHaveLength(12);

    const changed = await body<NotificationPrefRow[]>(await call("PATCH", "/api/v1/me/notification-preferences", { cookie, body: { changes: [{ event: "meeting_changes", channel: "email", enabled: false }] } }));
    expect(changed.find((r) => r.event === "meeting_changes")?.email.state).toBe("off");
    const again = await body<NotificationPrefRow[]>(await call("GET", "/api/v1/me/notification-preferences", { cookie }));
    expect(again.find((r) => r.event === "meeting_changes")?.email.state).toBe("off");
    // Turning it back on removes the stored override.
    await call("PATCH", "/api/v1/me/notification-preferences", { cookie, body: { changes: [{ event: "meeting_changes", channel: "email", enabled: true }] } });
    expect(await db().select().from(schema.notificationPreferences).where(eq(schema.notificationPreferences.userId, "usr_nadia")).all()).toHaveLength(0);

    const fixed = await call("PATCH", "/api/v1/me/notification-preferences", { cookie, body: { changes: [{ event: "logbook_missing", channel: "inApp", enabled: false }] } });
    expect(fixed.status).toBe(400);
    const hidden = await call("PATCH", "/api/v1/me/notification-preferences", { cookie, body: { changes: [{ event: "expense_submitted", channel: "inApp", enabled: false }] } });
    expect(hidden.status).toBe(400);
  });

  it("registers a push subscription once per browser", async () => {
    const cookie = await sessionFor("usr_nadia");
    const subscription = { endpoint: "https://push.example.com/abc", keys: { p256dh: "key", auth: "secret" } };
    expect((await call("POST", "/api/v1/me/push-subscriptions", { cookie, body: subscription })).status).toBe(200);
    expect((await call("POST", "/api/v1/me/push-subscriptions", { cookie, body: subscription })).status).toBe(200);
    expect(await db().select().from(schema.pushSubscriptions).where(eq(schema.pushSubscriptions.userId, "usr_nadia")).all()).toHaveLength(1);
    expect((await call("POST", "/api/v1/me/push-subscriptions", { cookie, body: { keys: {} } })).status).toBe(400);
    expect((await call("POST", "/api/v1/me/push-subscriptions", { cookie, body: { endpoint: "https://push.example.com/x" } })).status).toBe(400);
  });

  it("uploads a profile photo, points the profile at it and removes it", async () => {
    const cookie = await sessionFor("usr_imran");
    expect((await call("POST", "/api/v1/me/avatar/upload-url", { cookie, body: { type: "image/gif", size: 100 } })).status).toBe(400);
    expect((await call("POST", "/api/v1/me/avatar/upload-url", { cookie, body: { type: "image/png", size: 3 * 1024 * 1024 } })).status).toBe(400);

    const target = await body<{ uploadUrl: string; fileId: string }>(await call("POST", "/api/v1/me/avatar/upload-url", { cookie, body: { type: "image/png", size: 4 } }));
    // Not uploaded yet: refused.
    expect((await call("PUT", "/api/v1/me/avatar", { cookie, body: { fileId: target.fileId } })).status).toBe(400);
    const url = new URL(target.uploadUrl);
    expect((await call("PUT", url.pathname + url.search, { headers: { "content-type": "image/png" }, body: "abcd" })).status).toBe(200);

    // Someone else cannot use this file.
    expect((await call("PUT", "/api/v1/me/avatar", { as: "usr_karim", body: { fileId: target.fileId } })).status).toBe(400);
    const person = await body<Person>(await call("PUT", "/api/v1/me/avatar", { cookie, body: { fileId: target.fileId } }));
    expect(person.avatarUrl).toContain("/api/v1/people/usr_imran/avatar");
    expect((await call("GET", new URL(person.avatarUrl as string).pathname, { cookie })).status).toBe(200);

    const removed = await body<Person>(await call("DELETE", "/api/v1/me/avatar", { cookie }));
    expect(removed.avatarUrl).toBeUndefined();
  });
});

describe("sessions", () => {
  it("lists own sessions with this one first, and signs one out", async () => {
    const cookie = await sessionFor("usr_misbah");
    const list = await body<AccountSession[]>(await call("GET", "/api/v1/me/sessions", { cookie }));
    expect(list.length).toBeGreaterThanOrEqual(3);
    expect(list[0]).toMatchObject({ current: true, personId: "usr_misbah" });
    const phone = list.find((s) => s.deviceName === "Android phone");
    expect(phone).toMatchObject({ device: "phone", browser: "Chrome 131", city: "Dhaka", ip: "37.111.198.71", current: false });
    expect(list.find((s) => s.deviceName === "Windows PC")).toMatchObject({ device: "desktop", browser: "Chrome 131" });

    expect((await call("DELETE", `/api/v1/sessions/${list[0]?.id}`, { cookie })).status).toBe(409);
    expect((await call("DELETE", `/api/v1/sessions/${phone?.id}`, { cookie })).status).toBe(200);
    expect((await body<AccountSession[]>(await call("GET", "/api/v1/me/sessions", { cookie }))).some((s) => s.id === phone?.id)).toBe(false);
    expect((await call("DELETE", "/api/v1/sessions/ses_missing", { cookie })).status).toBe(404);
    expect(await auditActions()).toContain("session.revoked");
  });

  it("keeps other people's sessions away from Members and Admins", async () => {
    expect((await call("GET", "/api/v1/users/usr_tanvir/sessions", { as: "usr_misbah" })).status).toBe(403);
    expect((await call("GET", "/api/v1/users/usr_tanvir/sessions", { as: "usr_farhan" })).status).toBe(403);
    expect((await call("POST", "/api/v1/users/usr_tanvir/sessions/revoke", { as: "usr_farhan" })).status).toBe(403);
    const tanvir = await body<AccountSession[]>(await call("GET", "/api/v1/me/sessions", { as: "usr_tanvir" }));
    const other = tanvir.find((s) => s.deviceName === "iPad");
    // A Member cannot sign out a Superadmin's session either.
    expect((await call("DELETE", `/api/v1/sessions/${other?.id}`, { as: "usr_misbah" })).status).toBe(403);
  });

  it("lets a Superadmin see and force-sign-out another person", async () => {
    const cookie = await sessionFor("usr_tanvir");
    const theirs = await body<AccountSession[]>(await call("GET", "/api/v1/users/usr_tahmina/sessions", { cookie }));
    expect(theirs.every((s) => s.personId === "usr_tahmina" && !s.current)).toBe(true);
    const victim = await sessionFor("usr_tahmina");
    const res = await body<{ ended: number }>(await call("POST", "/api/v1/users/usr_tahmina/sessions/revoke", { cookie }));
    expect(res.ended).toBeGreaterThanOrEqual(2);
    expect((await call("GET", "/api/v1/me", { cookie: victim })).status).toBe(401);
    expect((await call("POST", "/api/v1/users/usr_tanvir/sessions/revoke", { cookie })).status).toBe(409);
    expect(await auditActions()).toContain("session.revoked_all");
  });

  it("signs out every other session of your own", async () => {
    const cookie = await sessionFor("usr_nadia");
    const second = await sessionFor("usr_nadia");
    const res = await body<{ ended: number }>(await call("POST", "/api/v1/me/sessions/revoke-others", { cookie }));
    expect(res.ended).toBeGreaterThanOrEqual(2);
    expect((await call("GET", "/api/v1/me", { cookie })).status).toBe(200);
    expect((await call("GET", "/api/v1/me", { cookie: second })).status).toBe(401);
    expect(await body(await call("POST", "/api/v1/me/sessions/revoke-others", { cookie }))).toEqual({ ended: 0 });
  });
});

describe("directory and roles", () => {
  it("lets any signed-in person read the directory, entities and roles", async () => {
    const people = await body<Person[]>(await call("GET", "/api/v1/people", { as: "usr_misbah" }));
    expect(people.length).toBeGreaterThanOrEqual(13);
    expect(people[0]).not.toHaveProperty("sessionCount");
    expect(await body<Person>(await call("GET", "/api/v1/people/usr_nadia", { as: "usr_misbah" }))).toMatchObject({ id: "usr_nadia" });
    expect((await call("GET", "/api/v1/people/usr_missing", { as: "usr_misbah" })).status).toBe(404);
    expect((await body<{ id: string }[]>(await call("GET", "/api/v1/entities", { as: "usr_misbah" }))).map((e) => e.id).sort()).toEqual(["lab", "solutions"]);
    const roles = await body<RoleSummary[]>(await call("GET", "/api/v1/roles", { as: "usr_misbah" }));
    expect(roles.find((r) => r.id === "role_software_developer")).toMatchObject({ name: "Software Developer", color: "#7e22ce", defaultLevel: "member", peopleCount: 3 });
    expect((await call("GET", "/api/v1/people")).status).toBe(401);
  });

  it("creates and edits roles for Superadmins only", async () => {
    const input = { name: "  Data   Analyst ", color: "#0E7490", defaultLevel: "member" };
    for (const as of ["usr_misbah", "usr_farhan"]) expect((await call("POST", "/api/v1/roles", { as, body: input })).status).toBe(403);
    const cookie = await sessionFor("usr_tanvir");
    const created = await body<RoleSummary>(await call("POST", "/api/v1/roles", { cookie, body: input }));
    expect(created).toMatchObject({ id: "role_data_analyst", name: "Data Analyst", color: "#0e7490", defaultLevel: "member", peopleCount: 0 });
    const dup = await call("POST", "/api/v1/roles", { cookie, body: { ...input, name: "data analyst" } });
    expect(dup.status).toBe(409);
    const badColor = await call("POST", "/api/v1/roles", { cookie, body: { ...input, name: "Other", color: "teal" } });
    expect((await errorOf(badColor)).details).toMatchObject({ field: "color" });
    expect((await errorOf(await call("POST", "/api/v1/roles", { cookie, body: { ...input, name: " " } }))).details).toMatchObject({ field: "name" });

    expect((await call("PATCH", "/api/v1/roles/role_data_analyst", { as: "usr_farhan", body: input })).status).toBe(403);
    const updated = await body<RoleSummary>(await call("PATCH", "/api/v1/roles/role_data_analyst", { cookie, body: { name: "Analyst", color: "#1d4ed8", defaultLevel: "admin" } }));
    expect(updated).toMatchObject({ name: "Analyst", color: "#1d4ed8", defaultLevel: "admin" });
    expect((await call("PATCH", "/api/v1/roles/role_nope", { cookie, body: input })).status).toBe(404);
    const actions = await auditActions();
    expect(actions).toContain("role.created");
    expect(actions).toContain("role.updated");
  });
});

describe("accounts", () => {
  it("shows account details to Admins and Superadmins, not Members", async () => {
    expect((await call("GET", "/api/v1/users", { as: "usr_misbah" })).status).toBe(403);
    expect((await call("GET", "/api/v1/users/usr_nadia", { as: "usr_misbah" })).status).toBe(403);
    const all = await body<PersonAccount[]>(await call("GET", "/api/v1/users", { as: "usr_farhan" }));
    expect(all.find((p) => p.id === "usr_tanvir")).toMatchObject({ sessionCount: expect.any(Number), lastActiveAt: expect.any(String) });
    expect(all.find((p) => p.id === "usr_ruma")).toMatchObject({ status: "invited", lastActiveAt: null, sessionCount: 0 });
    expect(all.find((p) => p.id === "usr_jamal")).toMatchObject({ status: "deactivated", deactivatedAt: expect.any(String) });
    const invited = await body<PersonAccount[]>(await call("GET", "/api/v1/users?status=invited", { as: "usr_tanvir" }));
    expect(invited.every((p) => p.status === "invited")).toBe(true);
    const lab = await body<PersonAccount[]>(await call("GET", "/api/v1/users?entityId=lab&level=member&q=nadia", { as: "usr_farhan" }));
    expect(lab.map((p) => p.id)).toEqual(["usr_nadia"]);
    expect((await call("GET", "/api/v1/users?level=boss", { as: "usr_farhan" })).status).toBe(400);
    expect(await body(await call("GET", "/api/v1/users/usr_nadia", { as: "usr_farhan" }))).toMatchObject({ id: "usr_nadia", email: "nadia@big-matrix.com" });
  });

  it("lets only Superadmins invite, resend and withdraw", async () => {
    const input = { name: "Lina Das", email: "lina@big-matrix.com", roleId: "role_designer", level: "member", entityIds: ["solutions", "lab"] };
    for (const as of ["usr_misbah", "usr_farhan"]) expect((await call("POST", "/api/v1/invites", { as, body: input })).status).toBe(403);
    const cookie = await sessionFor("usr_tanvir");
    const created = await body<PersonAccount>(await call("POST", "/api/v1/invites", { cookie, body: input }));
    expect(created).toMatchObject({ name: "Lina Das", email: "lina@big-matrix.com", status: "invited", level: "member", entityIds: ["lab", "solutions"], role: { id: "role_designer" } });
    expect(await auditActions()).toContain("person.invited");

    const dup = await call("POST", "/api/v1/invites", { cookie, body: input });
    expect(dup.status).toBe(409);
    expect((await errorOf(dup)).details).toMatchObject({ field: "email" });
    expect((await errorOf(await call("POST", "/api/v1/invites", { cookie, body: { ...input, email: "x@big-matrix.com", roleId: "role_none" } }))).details).toMatchObject({ field: "roleId" });
    expect((await call("POST", "/api/v1/invites", { cookie, body: { ...input, email: "x@big-matrix.com", entityIds: [] } })).status).toBe(400);

    // The link in the email checks out, resending replaces it.
    const first = /token=([^\s]+)/.exec(((await db().select().from(schema.outbox).where(eq(schema.outbox.recipient, "lina@big-matrix.com")).all())[0]?.payload as { text: string }).text)?.[1] as string;
    expect((await call("POST", "/api/v1/invites/check", { body: { token: first } })).status).toBe(200);
    expect((await call("POST", `/api/v1/invites/${created.id}/resend`, { as: "usr_farhan" })).status).toBe(403);
    expect((await call("POST", `/api/v1/invites/${created.id}/resend`, { cookie })).status).toBe(200);
    expect((await call("POST", "/api/v1/invites/check", { body: { token: first } })).status).toBe(404);

    expect((await call("DELETE", `/api/v1/invites/${created.id}`, { as: "usr_farhan" })).status).toBe(403);
    expect((await call("DELETE", `/api/v1/invites/${created.id}`, { cookie })).status).toBe(200);
    expect((await call("GET", `/api/v1/users/${created.id}`, { cookie })).status).toBe(404);
    expect((await call("DELETE", "/api/v1/invites/usr_nadia", { cookie })).status).toBe(409);
    expect((await call("POST", "/api/v1/invites/usr_nadia/resend", { cookie })).status).toBe(409);
    // Withdrawn invites free the email for a new invite.
    expect((await call("POST", "/api/v1/invites", { cookie, body: input })).status).toBe(200);
    const actions = await auditActions();
    for (const action of ["person.invite_resent", "person.invite_revoked"]) expect(actions).toContain(action);
  });

  it("changes role, level and entities for Superadmins only", async () => {
    for (const as of ["usr_misbah", "usr_farhan"]) {
      expect((await call("PATCH", "/api/v1/users/usr_nadia/role", { as, body: { roleId: "role_designer" } })).status).toBe(403);
      expect((await call("PATCH", "/api/v1/users/usr_nadia/entities", { as, body: { entityIds: ["lab"] } })).status).toBe(403);
    }
    const cookie = await sessionFor("usr_tanvir");
    const role = await body<PersonAccount>(await call("PATCH", "/api/v1/users/usr_nadia/role", { cookie, body: { roleId: "role_designer" } }));
    expect(role.role).toMatchObject({ id: "role_designer" });
    const level = await body<PersonAccount>(await call("PATCH", "/api/v1/users/usr_nadia/role", { cookie, body: { level: "admin" } }));
    expect(level.level).toBe("admin");
    const entities = await body<PersonAccount>(await call("PATCH", "/api/v1/users/usr_nadia/entities", { cookie, body: { entityIds: ["solutions", "lab"] } }));
    expect(entities.entityIds).toEqual(["lab", "solutions"]);
    expect((await errorOf(await call("PATCH", "/api/v1/users/usr_nadia/role", { cookie, body: { roleId: "role_none" } }))).details).toMatchObject({ field: "roleId" });
    expect((await call("PATCH", "/api/v1/users/usr_nadia/role", { cookie, body: {} })).status).toBe(400);
    expect((await call("PATCH", "/api/v1/users/usr_nadia/entities", { cookie, body: { entityIds: ["moon"] } })).status).toBe(400);
    expect((await call("PATCH", "/api/v1/users/usr_missing/role", { cookie, body: { level: "member" } })).status).toBe(404);
    const actions = await auditActions();
    for (const action of ["person.role_changed", "person.level_changed", "person.entities_changed"]) expect(actions).toContain(action);
  });

  it("resets a password and 2FA for Superadmins only", async () => {
    for (const as of ["usr_misbah", "usr_farhan"]) {
      expect((await call("POST", "/api/v1/users/usr_karim/reset-password", { as, body: undefined })).status).toBe(403);
      expect((await call("POST", "/api/v1/users/usr_tahmina/reset-2fa", { as })).status).toBe(403);
    }
    const cookie = await sessionFor("usr_tanvir");
    expect((await call("POST", "/api/v1/users/usr_ruma/reset-password", { cookie })).status).toBe(409);
    expect((await call("POST", "/api/v1/users/usr_jamal/reset-password", { cookie })).status).toBe(409);
    expect((await call("POST", "/api/v1/users/usr_misbah/reset-2fa", { cookie })).status).toBe(409);
    const cleared = await body<PersonAccount>(await call("POST", "/api/v1/users/usr_tahmina/reset-2fa", { cookie }));
    expect(cleared.twoFactorEnabled).toBe(false);
    expect((await call("POST", "/api/v1/users/usr_tahmina/reset-2fa", { cookie })).status).toBe(409);
    const actions = await auditActions();
    expect(actions).toContain("person.two_factor_reset");
  });

  it("deactivates, ends sessions, and reactivates", async () => {
    const victim = await sessionFor("usr_imran");
    expect((await call("POST", "/api/v1/users/usr_imran/deactivate", { as: "usr_farhan" })).status).toBe(403);
    expect((await call("POST", "/api/v1/users/usr_imran/deactivate", { as: "usr_misbah" })).status).toBe(403);
    const cookie = await sessionFor("usr_tanvir");
    const done = await body<PersonAccount>(await call("POST", "/api/v1/users/usr_imran/deactivate", { cookie }));
    expect(done).toMatchObject({ status: "deactivated", sessionCount: 0, deactivatedAt: expect.any(String) });
    expect((await call("GET", "/api/v1/me", { cookie: victim })).status).toBe(401);
    expect(await db().select().from(schema.sessions).where(eq(schema.sessions.userId, "usr_imran")).all()).toHaveLength(0);
    expect((await call("POST", "/api/auth/sign-in", { body: { email: "imran@big-matrix.com", password: "correct-horse-battery" } })).status).toBe(400);
    expect((await call("POST", "/api/v1/users/usr_tanvir/deactivate", { cookie })).status).toBe(409);

    expect((await call("POST", "/api/v1/users/usr_imran/reactivate", { as: "usr_farhan" })).status).toBe(403);
    const back = await body<PersonAccount>(await call("POST", "/api/v1/users/usr_imran/reactivate", { cookie }));
    expect(back.status).toBe("active");
    // Someone who never set a password returns to Invited.
    await call("POST", "/api/v1/users/usr_ruma/deactivate", { cookie });
    expect((await body<PersonAccount>(await call("POST", "/api/v1/users/usr_ruma/reactivate", { cookie }))).status).toBe("invited");
    const actions = await auditActions();
    for (const action of ["person.deactivated", "person.reactivated"]) expect(actions).toContain(action);
  });

  it("never lets the last active Superadmin lose that level", async () => {
    const tanvir = await sessionFor("usr_tanvir");
    const monir = await body<PersonAccount>(await call("POST", "/api/v1/users/usr_monir/deactivate", { cookie: tanvir }));
    expect(monir.status).toBe("deactivated");
    const demote = await call("PATCH", "/api/v1/users/usr_tanvir/role", { cookie: tanvir, body: { level: "admin" } });
    expect(demote.status).toBe(409);
    expect((await errorOf(demote)).message).toMatch(/last Superadmin/);
    expect((await body<Person>(await call("GET", "/api/v1/people/usr_tanvir", { cookie: tanvir }))).level).toBe("superadmin");

    // With a second Superadmin the first can step down.
    await call("POST", "/api/v1/users/usr_monir/reactivate", { cookie: tanvir });
    const stepDown = await call("PATCH", "/api/v1/users/usr_tanvir/role", { cookie: tanvir, body: { level: "admin" } });
    expect(stepDown.status).toBe(200);
    // Tanvir is an Admin now: Superadmin routes are closed to him, and monir restores him.
    expect((await call("POST", "/api/v1/users/usr_nadia/deactivate", { cookie: tanvir })).status).toBe(403);
    const monirCookie = await sessionFor("usr_monir");
    expect((await call("PATCH", "/api/v1/users/usr_tanvir/role", { cookie: monirCookie, body: { level: "superadmin" } })).status).toBe(200);
  });
});
