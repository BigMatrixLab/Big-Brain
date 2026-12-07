import { schema } from "@big-brain/db";
import type { EmailCodeSent, Person, SecurityOverview, SignInResult } from "@big-brain/types";
import { eq } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { seed as peopleSeed } from "../src/modules/people/seed";
import { call, db, seedModule, seedPeople, sessionFor } from "./helpers";

// Opening an account from an invite: the person has to turn notifications on to finish, and can choose email codes
// (instead of an authenticator app) for two-step sign-in.

const PASSWORD = "a-much-longer-passphrase";
const subscription = { endpoint: "https://push.example.com/abc", keys: { p256dh: "key", auth: "secret" } };

beforeAll(async () => {
  await seedPeople();
  await seedModule(peopleSeed);
});

function cookieOf(res: Response): string {
  const raw = res.headers.getSetCookie().find((c) => c.startsWith("bb_session="));
  if (!raw) throw new Error("No session cookie was set");
  return raw.split(";")[0] as string;
}

const accept = async (token: string, displayName: string) => {
  const res = await call("POST", "/api/v1/invites/accept", { body: { token, password: PASSWORD, profile: { displayName } } });
  expect(res.status).toBe(200);
  return cookieOf(res);
};
const me = async (cookie: string) => (await (await call("GET", "/api/v1/me", { cookie })).json()) as Person;
const complete = (cookie: string, notifications: string) => call("POST", "/api/v1/me/setup/complete", { cookie, body: { notifications } });

async function lastCode(to: string): Promise<string> {
  const rows = (await db().select().from(schema.outbox).where(eq(schema.outbox.recipient, to)).all()).filter((r) => r.channel === "email").sort((a, b) => b.createdAt - a.createdAt);
  const text = (rows[0]?.payload as { text: string } | undefined)?.text ?? "";
  const code = /\b(\d{6})\b/.exec(text)?.[1];
  if (!code) throw new Error(`No code emailed to ${to}`);
  return code;
}

describe("finishing a new account", () => {
  let cookie = "";

  it("leaves the account pending until notifications are on; long-standing accounts are not", async () => {
    cookie = await accept("demo-invite", "Ruma B.");
    expect((await me(cookie)).setupPending).toBe(true);
    expect((await me(await sessionFor("usr_misbah"))).setupPending).toBeUndefined();
  });

  it("will not finish without a push subscription", async () => {
    const res = await complete(cookie, "on");
    expect(res.status).toBe(409);
    expect(((await res.json()) as { error: { message: string } }).error.message).toMatch(/turn them on/i);
    expect((await me(cookie)).setupPending).toBe(true);
    expect((await complete(cookie, "maybe")).status).toBe(400);
  });

  it("finishes once a device has notifications on", async () => {
    expect((await call("POST", "/api/v1/me/push-subscriptions", { cookie, body: subscription })).status).toBe(200);
    const res = await complete(cookie, "on");
    expect(res.status).toBe(200);
    expect(((await res.json()) as Person).setupPending).toBeUndefined();
    expect((await me(cookie)).setupPending).toBeUndefined();
    // Asking again changes nothing.
    expect((await complete(cookie, "on")).status).toBe(200);
  });

  it("lets a device that cannot do push say so and finish", async () => {
    await db().update(schema.users).set({ setupCompletedAt: null }).where(eq(schema.users.id, "usr_imran"));
    const other = await sessionFor("usr_imran");
    expect((await me(other)).setupPending).toBe(true);
    expect((await complete(other, "unsupported")).status).toBe(200);
    expect((await me(other)).setupPending).toBeUndefined();
  });

  it("lets an Admin turn push on before they have set up 2FA", async () => {
    const admin = await accept("admin-invite", "Shirin Sultana");
    // Without 2FA an Admin is blocked from most of the API, but not from this.
    expect((await call("GET", "/api/v1/people", { cookie: admin })).status).toBe(403);
    expect((await call("POST", "/api/v1/me/push-subscriptions", { cookie: admin, body: { ...subscription, endpoint: "https://push.example.com/admin" } })).status).toBe(200);
    expect((await complete(admin, "on")).status).toBe(200);
  });
});

describe("email codes for two-step sign-in", () => {
  const EMAIL = "nadia@big-matrix.com";
  let cookie = "";

  it("emails a code to the account address, and not twice in a row", async () => {
    cookie = await sessionFor("usr_nadia");
    const res = await call("POST", "/api/auth/two-factor/email/send", { cookie });
    expect(res.status).toBe(200);
    expect((await res.json()) as EmailCodeSent).toEqual({ sentTo: "na***@big-matrix.com", resendInSeconds: 30 });
    expect(await lastCode(EMAIL)).toMatch(/^\d{6}$/);
    expect((await call("POST", "/api/auth/two-factor/email/send", { cookie })).status).toBe(429);
    expect((await call("POST", "/api/auth/two-factor/email/send")).status).toBe(401);
  });

  it("turns on only when the emailed code is typed back", async () => {
    expect((await me(cookie)).twoFactorEnabled).toBe(false);
    const wrong = await call("POST", "/api/auth/two-factor/email/confirm", { cookie, body: { code: "000000" } });
    expect(wrong.status).toBe(400);
    expect((await me(cookie)).twoFactorEnabled).toBe(false);
    const ok = await call("POST", "/api/auth/two-factor/email/confirm", { cookie, body: { code: await lastCode(EMAIL) } });
    expect(ok.status).toBe(200);
    expect((await me(cookie)).twoFactorEnabled).toBe(true);
    const security = (await (await call("GET", "/api/v1/me/security", { cookie })).json()) as SecurityOverview;
    expect(security.methods).toEqual(["email"]);
    // The code is used up.
    expect((await call("POST", "/api/auth/two-factor/email/confirm", { cookie, body: { code: await lastCode(EMAIL) } })).status).toBe(400);
  });

  it("then asks for an email code at sign-in, and the code works", async () => {
    const res = await call("POST", "/api/auth/sign-in", { body: { email: EMAIL, password: "correct-horse-battery" } });
    expect(res.status).toBe(200);
    expect((await res.json()) as SignInResult).toEqual({ next: "two_factor", methods: ["email"] });
    const pending = cookieOf(res);
    expect((await call("POST", "/api/auth/two-factor/send-email-code", { cookie: pending })).status).toBe(200);
    const done = await call("POST", "/api/auth/two-factor/verify", { cookie: pending, body: { code: await lastCode(EMAIL), method: "email" } });
    expect(done.status).toBe(200);
    expect(await done.json()).toEqual({ next: "done" });
  });
});
