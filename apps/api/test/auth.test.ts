import { schema } from "@big-brain/db";
import { and, eq } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { seed as peopleSeed } from "../src/modules/people/seed";
import { totpNow } from "../src/lib/totp";
import { call, db, seedModule, seedPeople, sessionFor } from "./helpers";

const PASSWORD = "correct-horse-battery";
const SECRET = "JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP";
const NEW_PASSWORD = "a-much-longer-passphrase";

interface ErrorBody {
  error: { code: string; message: string; details: Record<string, unknown> };
}

beforeAll(async () => {
  await seedPeople();
  await seedModule(peopleSeed);
});

const signIn = (email: string, password = PASSWORD) => call("POST", "/api/auth/sign-in", { body: { email, password } });

function cookieOf(res: Response): string {
  const raw = res.headers.getSetCookie().find((c) => c.startsWith("bb_session="));
  if (!raw) throw new Error("No session cookie was set");
  return raw.split(";")[0] as string;
}

async function lastEmail(to: string): Promise<{ subject: string; text: string }> {
  const rows = (await db().select().from(schema.outbox).where(eq(schema.outbox.recipient, to)).all()).sort((a, b) => b.createdAt - a.createdAt);
  const payload = rows[0]?.payload as { subject: string; text: string } | undefined;
  if (!payload) throw new Error(`No email for ${to}`);
  return payload;
}

async function jsonOf<T>(res: Response): Promise<T> {
  return (await res.json()) as T;
}

describe("sign-in", () => {
  it("signs in a person without 2FA and opens the app", async () => {
    const res = await signIn("misbah@big-matrix.com");
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ next: "done" });
    const cookie = cookieOf(res);
    const me = await jsonOf<{ id: string; email: string }>(await call("GET", "/api/v1/me", { cookie }));
    expect(me).toMatchObject({ id: "usr_misbah", email: "misbah@big-matrix.com" });
    expect(await jsonOf(await call("GET", "/api/auth/session", { cookie }))).toEqual({ signedIn: true });
  });

  it("reports signed out without a session", async () => {
    expect(await jsonOf(await call("GET", "/api/auth/session"))).toEqual({ signedIn: false });
  });

  it("counts wrong passwords with attemptsLeft", async () => {
    const first = await signIn("imran@big-matrix.com", "wrong-password-here");
    expect(first.status).toBe(400);
    expect((await jsonOf<ErrorBody>(first)).error).toMatchObject({ code: "invalid_input", message: "Email or password is wrong", details: { attemptsLeft: 4 } });
    const second = await signIn("imran@big-matrix.com", "wrong-password-here");
    expect((await jsonOf<ErrorBody>(second)).error.details).toMatchObject({ attemptsLeft: 3 });
    // A correct password clears the count.
    expect((await signIn("imran@big-matrix.com")).status).toBe(200);
    const again = await signIn("imran@big-matrix.com", "wrong-password-here");
    expect((await jsonOf<ErrorBody>(again)).error.details).toMatchObject({ attemptsLeft: 4 });
  });

  it("answers an unknown email the same way as a wrong password", async () => {
    const res = await signIn("nobody@big-matrix.com", "wrong-password-here");
    expect(res.status).toBe(400);
    expect((await jsonOf<ErrorBody>(res)).error).toMatchObject({ code: "invalid_input", details: { attemptsLeft: 4 } });
  });

  it("locks the account for 15 minutes after five wrong passwords", async () => {
    for (const left of [4, 3, 2, 1]) {
      const res = await signIn("karim@big-matrix.com", "wrong-password-here");
      expect((await jsonOf<ErrorBody>(res)).error.details).toMatchObject({ attemptsLeft: left });
    }
    const locked = await signIn("karim@big-matrix.com", "wrong-password-here");
    expect(locked.status).toBe(429);
    expect((await jsonOf<ErrorBody>(locked)).error).toMatchObject({ code: "rate_limited" });
    // Even the right password waits.
    expect((await signIn("karim@big-matrix.com")).status).toBe(429);
  });

  it("refuses deactivated and invited accounts like a wrong password", async () => {
    expect((await signIn("jamal@big-matrix.com")).status).toBe(400);
    expect((await signIn("ruma@big-matrix.com")).status).toBe(400);
  });

  it("signs out and ends the session", async () => {
    const cookie = cookieOf(await signIn("nadia@big-matrix.com"));
    expect((await call("POST", "/api/auth/sign-out", { cookie })).status).toBe(200);
    expect((await call("GET", "/api/v1/me", { cookie })).status).toBe(401);
  });
});

describe("second step", () => {
  it("asks for the second step and finishes with an authenticator code", async () => {
    const res = await signIn("tanvir@big-matrix.com");
    expect(await res.json()).toEqual({ next: "two_factor", methods: ["app", "email"] });
    const cookie = cookieOf(res);
    // Pending sign-ins cannot open the app.
    expect((await call("GET", "/api/v1/me", { cookie })).status).toBe(401);
    expect(await jsonOf(await call("GET", "/api/auth/session", { cookie }))).toEqual({ signedIn: false });

    const wrong = await call("POST", "/api/auth/two-factor/verify", { cookie, body: { code: "000000", method: "app" } });
    expect(wrong.status).toBe(400);
    expect((await jsonOf<ErrorBody>(wrong)).error).toMatchObject({ message: "That code is not right.", details: { attemptsLeft: 4 } });

    const ok = await call("POST", "/api/auth/two-factor/verify", { cookie, body: { code: await totpNow(SECRET), method: "app" } });
    expect(ok.status).toBe(200);
    expect((await call("GET", "/api/v1/me", { cookie })).status).toBe(200);
  });

  it("ends the pending sign-in after five wrong codes", async () => {
    const cookie = cookieOf(await signIn("farhan@big-matrix.com"));
    for (let i = 0; i < 4; i++) await call("POST", "/api/auth/two-factor/verify", { cookie, body: { code: "111111", method: "app" } });
    const last = await call("POST", "/api/auth/two-factor/verify", { cookie, body: { code: "111111", method: "app" } });
    expect(last.status).toBe(429);
    expect((await call("POST", "/api/auth/two-factor/verify", { cookie, body: { code: await totpNow(SECRET), method: "app" } })).status).toBe(401);
  });

  it("accepts a recovery code once", async () => {
    const first = cookieOf(await signIn("rafi@big-matrix.com"));
    const used = await call("POST", "/api/auth/two-factor/verify", { cookie: first, body: { code: "abcd-efgh", method: "recovery" } });
    expect(used.status).toBe(200);
    const second = cookieOf(await signIn("rafi@big-matrix.com"));
    const again = await call("POST", "/api/auth/two-factor/verify", { cookie: second, body: { code: "ABCD-EFGH", method: "recovery" } });
    expect(again.status).toBe(400);
    expect((await jsonOf<ErrorBody>(again)).error).toMatchObject({ message: "That recovery code is not right, or it was already used." });
    // The next recovery code still works.
    const other = await call("POST", "/api/auth/two-factor/verify", { cookie: second, body: { code: "BCDE-FGHJ", method: "recovery" } });
    expect(other.status).toBe(200);
  });

  it("sends an email code, masks the address and limits resends", async () => {
    const cookie = cookieOf(await signIn("monir@big-matrix.com"));
    const sent = await call("POST", "/api/auth/two-factor/send-email-code", { cookie });
    expect(await sent.json()).toEqual({ sentTo: "mo***@big-matrix.com", resendInSeconds: 30 });
    const again = await call("POST", "/api/auth/two-factor/send-email-code", { cookie });
    expect(again.status).toBe(429);

    const wrong = await call("POST", "/api/auth/two-factor/verify", { cookie, body: { code: "000000", method: "email" } });
    expect(wrong.status).toBe(400);
    const code = /(\d{6})/.exec((await lastEmail("monir@big-matrix.com")).text)?.[1];
    expect(code).toBeDefined();
    const ok = await call("POST", "/api/auth/two-factor/verify", { cookie, body: { code, method: "email" } });
    expect(ok.status).toBe(200);
    // The code is single use: the session is promoted and the hash cleared.
    expect((await call("GET", "/api/v1/me", { cookie })).status).toBe(200);
  });

  it("skips the second step on a trusted device", async () => {
    const res = await signIn("tahmina@big-matrix.com");
    const cookie = cookieOf(res);
    const verify = await call("POST", "/api/auth/two-factor/verify", { cookie, body: { code: await totpNow(SECRET), method: "app", rememberDevice: true } });
    const trust = verify.headers.getSetCookie().find((c) => c.startsWith("bb_device="));
    expect(trust).toBeDefined();
    const next = await call("POST", "/api/auth/sign-in", { headers: { cookie: (trust as string).split(";")[0] as string }, body: { email: "tahmina@big-matrix.com", password: PASSWORD } });
    expect(await next.json()).toEqual({ next: "done" });
  });
});

describe("temporary password", () => {
  it("forces a new password before anything else, and works once", async () => {
    const reset = await call("POST", "/api/v1/users/usr_ayesha/reset-password", { as: "usr_tanvir" });
    expect(await reset.json()).toEqual({ emailedTo: "ayesha@big-matrix.com" });
    const temporary = /\n\n(\S{14})\n\n/.exec((await lastEmail("ayesha@big-matrix.com")).text)?.[1] as string;
    expect(temporary).toHaveLength(14);

    const res = await signIn("ayesha@big-matrix.com", temporary);
    expect(await res.json()).toEqual({ next: "change_password" });
    const cookie = cookieOf(res);
    const blocked = await call("GET", "/api/v1/me", { cookie });
    expect(blocked.status).toBe(403);
    expect((await jsonOf<ErrorBody>(blocked)).error.code).toBe("password_change_required");

    const weak = await call("POST", "/api/auth/change-password", { cookie, body: { next: "short" } });
    expect((await jsonOf<ErrorBody>(weak)).error.details).toHaveProperty("next");
    const same = await call("POST", "/api/auth/change-password", { cookie, body: { next: temporary } });
    expect((await jsonOf<ErrorBody>(same)).error.details).toHaveProperty("next");
    const done = await call("POST", "/api/auth/change-password", { cookie, body: { next: NEW_PASSWORD } });
    expect(done.status).toBe(200);
    expect((await call("GET", "/api/v1/me", { cookie })).status).toBe(200);

    // The temporary password is gone; the new one works.
    expect((await signIn("ayesha@big-matrix.com", temporary)).status).toBe(400);
    expect((await signIn("ayesha@big-matrix.com", NEW_PASSWORD)).status).toBe(200);
  });

  it("refuses a temporary password that was already used", async () => {
    await call("POST", "/api/v1/users/usr_nadia/reset-password", { as: "usr_tanvir" });
    const temporary = /\n\n(\S{14})\n\n/.exec((await lastEmail("nadia@big-matrix.com")).text)?.[1] as string;
    expect((await signIn("nadia@big-matrix.com", temporary)).status).toBe(200);
    const second = await signIn("nadia@big-matrix.com", temporary);
    expect(second.status).toBe(400);
    expect((await jsonOf<ErrorBody>(second)).error.message).toMatch(/already used or has expired/);
  });

  it("still asks for the second step when 2FA is on, then a new password", async () => {
    await call("POST", "/api/v1/users/usr_tahmina/reset-password", { as: "usr_tanvir" });
    const temporary = /\n\n(\S{14})\n\n/.exec((await lastEmail("tahmina@big-matrix.com")).text)?.[1] as string;
    const res = await signIn("tahmina@big-matrix.com", temporary);
    expect(await jsonOf<{ next: string }>(res)).toMatchObject({ next: "two_factor" });
    const cookie = cookieOf(res);
    const verified = await call("POST", "/api/auth/two-factor/verify", { cookie, body: { code: await totpNow(SECRET), method: "app" } });
    expect(await verified.json()).toEqual({ next: "change_password" });
    expect((await call("GET", "/api/v1/me", { cookie })).status).toBe(403);
    expect((await call("POST", "/api/auth/change-password", { cookie, body: { next: NEW_PASSWORD } })).status).toBe(200);
    expect((await call("GET", "/api/v1/me", { cookie })).status).toBe(200);
    // Put the demo password back for the tests that follow.
    expect((await call("POST", "/api/auth/change-password", { cookie, body: { current: NEW_PASSWORD, next: PASSWORD } })).status).toBe(200);
  });
});

describe("forgot and reset password", () => {
  it("answers the same for unknown emails and rejects bad input", async () => {
    const known = await call("POST", "/api/auth/forgot-password", { body: { email: "tahmina@big-matrix.com" } });
    const unknown = await call("POST", "/api/auth/forgot-password", { body: { email: "nobody@big-matrix.com" } });
    expect(known.status).toBe(200);
    expect(unknown.status).toBe(200);
    expect(await known.json()).toEqual(await unknown.json());
    expect((await call("POST", "/api/auth/forgot-password", { body: { email: "not-an-email" } })).status).toBe(400);
  });

  it("checks the seeded demo link with a masked address", async () => {
    const res = await call("POST", "/api/auth/reset-password/check", { body: { token: "demo-reset" } });
    expect(await res.json()).toEqual({ email: "ay***@big-matrix.com" });
    const missing = await call("POST", "/api/auth/reset-password/check", { body: { token: "nope" } });
    expect(missing.status).toBe(404);
  });

  it("resets the password from the emailed link and ends every session", async () => {
    await call("POST", "/api/auth/forgot-password", { body: { email: "misbah@big-matrix.com" } });
    const token = /token=([^\s]+)/.exec((await lastEmail("misbah@big-matrix.com")).text)?.[1] as string;
    expect(token).toBeTruthy();
    const oldSession = await sessionFor("usr_misbah");

    expect((await call("POST", "/api/auth/reset-password/check", { body: { token } })).status).toBe(200);
    const weak = await call("POST", "/api/auth/reset-password", { body: { token, password: "short" } });
    expect((await jsonOf<ErrorBody>(weak)).error.details).toHaveProperty("password");
    expect((await call("POST", "/api/auth/reset-password", { body: { token, password: NEW_PASSWORD } })).status).toBe(200);

    expect((await call("GET", "/api/v1/me", { cookie: oldSession })).status).toBe(401);
    expect((await signIn("misbah@big-matrix.com")).status).toBe(400);
    expect((await signIn("misbah@big-matrix.com", NEW_PASSWORD)).status).toBe(200);
    // The link works once.
    expect((await call("POST", "/api/auth/reset-password", { body: { token, password: NEW_PASSWORD } })).status).toBe(404);
    const audit = await db().select().from(schema.auditLog).where(and(eq(schema.auditLog.actorId, "usr_misbah"), eq(schema.auditLog.action, "account.password_changed"))).all();
    expect(audit.length).toBeGreaterThan(0);
  });
});

describe("invites", () => {
  it("shows an invite and the reason an invite link does not work", async () => {
    const ok = await call("POST", "/api/v1/invites/check", { body: { token: "demo-invite" } });
    expect(await ok.json()).toMatchObject({ name: "Ruma Begum", email: "ruma@big-matrix.com", roleName: "Research Assistant", entityNames: ["Lab"], level: "member" });
    for (const [token, reason] of [["expired-invite", "expired"], ["no-such-invite", "unknown"]] as const) {
      const res = await call("POST", "/api/v1/invites/check", { body: { token } });
      expect(res.status).toBe(404);
      expect((await jsonOf<ErrorBody>(res)).error).toMatchObject({ code: "not_found", details: { reason } });
    }
  });

  it("accepts an invite, signs the person in and uses the link up", async () => {
    const profile = { displayName: "Ruma B.", title: "Research Assistant", phone: "+880 1712 345678" };
    const weak = await call("POST", "/api/v1/invites/accept", { body: { token: "demo-invite", password: "short", profile } });
    expect((await jsonOf<ErrorBody>(weak)).error.details).toHaveProperty("password");
    const noName = await call("POST", "/api/v1/invites/accept", { body: { token: "demo-invite", password: NEW_PASSWORD, profile: { displayName: " " } } });
    expect(noName.status).toBe(400);

    const res = await call("POST", "/api/v1/invites/accept", { body: { token: "demo-invite", password: NEW_PASSWORD, profile } });
    expect(res.status).toBe(200);
    const me = await jsonOf<{ id: string; name: string; status: string; phone: string }>(await call("GET", "/api/v1/me", { cookie: cookieOf(res) }));
    expect(me).toMatchObject({ id: "usr_ruma", name: "Ruma B.", status: "active", phone: "+880 1712 345678" });

    const used = await call("POST", "/api/v1/invites/check", { body: { token: "demo-invite" } });
    expect((await jsonOf<ErrorBody>(used)).error.details).toMatchObject({ reason: "used" });
    expect((await signIn("ruma@big-matrix.com", NEW_PASSWORD)).status).toBe(200);
  });

  it("creates the account from an invite that has none, and an Admin must then set up 2FA", async () => {
    const res = await call("POST", "/api/v1/invites/accept", { body: { token: "admin-invite", password: NEW_PASSWORD, profile: { displayName: "Shirin Sultana" } } });
    expect(res.status).toBe(200);
    const cookie = cookieOf(res);
    const me = await jsonOf<{ level: string; entityIds: string[]; role: { name: string }; twoFactorEnabled: boolean }>(await call("GET", "/api/v1/me", { cookie }));
    expect(me).toMatchObject({ level: "admin", entityIds: ["lab", "solutions"], role: { name: "Project Manager" }, twoFactorEnabled: false });
    const blocked = await call("GET", "/api/v1/people", { cookie });
    expect(blocked.status).toBe(403);
    expect((await jsonOf<ErrorBody>(blocked)).error.code).toBe("two_factor_required");
  });
});

describe("two-step sign-in setup", () => {
  it("blocks an Admin without 2FA until setup is confirmed, then shows recovery codes once", async () => {
    const cookie = await sessionFor("usr_sadia");
    const blocked = await call("GET", "/api/v1/people", { cookie });
    expect((await jsonOf<ErrorBody>(blocked)).error.code).toBe("two_factor_required");
    expect((await call("GET", "/api/v1/me", { cookie })).status).toBe(200);

    const early = await call("POST", "/api/auth/two-factor/confirm", { cookie, body: { code: "123456" } });
    expect(early.status).toBe(409);
    const setup = await jsonOf<{ secret: string; otpauthUrl: string }>(await call("POST", "/api/auth/two-factor/setup", { cookie }));
    expect(setup.otpauthUrl).toContain("otpauth://totp/");
    const wrong = await call("POST", "/api/auth/two-factor/confirm", { cookie, body: { code: "000000" } });
    expect(wrong.status).toBe(400);
    expect((await jsonOf<ErrorBody>(wrong)).error.details).toHaveProperty("code");

    const done = await jsonOf<{ recoveryCodes: string[] }>(await call("POST", "/api/auth/two-factor/confirm", { cookie, body: { code: await totpNow(setup.secret) } }));
    expect(done.recoveryCodes).toHaveLength(10);
    expect((await call("GET", "/api/v1/people", { cookie })).status).toBe(200);
    expect(await jsonOf(await call("GET", "/api/v1/me/security", { cookie }))).toMatchObject({ twoFactorEnabled: true, recoveryCodesLeft: 10, methods: ["app", "email"] });
  });

  it("regenerates recovery codes only with 2FA on, and audits it", async () => {
    const member = await call("POST", "/api/auth/two-factor/recovery-codes", { as: "usr_imran" });
    expect(member.status).toBe(409);
    const res = await jsonOf<{ codes: string[] }>(await call("POST", "/api/auth/two-factor/recovery-codes", { as: "usr_tahmina" }));
    expect(res.codes).toHaveLength(10);
    const old = cookieOf(await signIn("tahmina@big-matrix.com"));
    const rejected = await call("POST", "/api/auth/two-factor/verify", { cookie: old, body: { code: "CDEF-GHJK", method: "recovery" } });
    expect(rejected.status).toBe(400);
    const accepted = await call("POST", "/api/auth/two-factor/verify", { cookie: old, body: { code: res.codes[0], method: "recovery" } });
    expect(accepted.status).toBe(200);
    const audit = await db().select().from(schema.auditLog).where(eq(schema.auditLog.action, "account.recovery_codes_regenerated")).all();
    expect(audit.length).toBeGreaterThan(0);
  });
});

describe("change password from Settings", () => {
  it("checks the current password and the new one, and signs out other sessions", async () => {
    const cookie = await sessionFor("usr_karim");
    const other = await sessionFor("usr_karim");
    const wrong = await call("POST", "/api/auth/change-password", { cookie, body: { current: "not-the-password", next: NEW_PASSWORD } });
    expect(wrong.status).toBe(400);
    expect((await jsonOf<ErrorBody>(wrong)).error.details).toHaveProperty("current");
    const weak = await call("POST", "/api/auth/change-password", { cookie, body: { current: PASSWORD, next: "password1234" } });
    expect((await jsonOf<ErrorBody>(weak)).error.details).toHaveProperty("next");
    const ok = await call("POST", "/api/auth/change-password", { cookie, body: { current: PASSWORD, next: "yet-another-long-phrase" } });
    expect(ok.status).toBe(200);
    expect((await call("GET", "/api/v1/me", { cookie })).status).toBe(200);
    expect((await call("GET", "/api/v1/me", { cookie: other })).status).toBe(401);
    expect(await jsonOf(await call("GET", "/api/v1/me/security", { cookie }))).toMatchObject({ passwordChangedAt: expect.any(String) });
  });
});
