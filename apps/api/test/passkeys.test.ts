import { env } from "cloudflare:test";
import { schema } from "@big-brain/db";
import type { AuditEntry, Page, Passkey, PasskeyAssertion, PasskeyCreationOptions, PasskeyRegistration, PasskeySignInOptions, PersonAccount } from "@big-brain/types";
import { eq } from "drizzle-orm";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { base64UrlToBytes, bytesToBase64Url } from "../src/lib/crypto";
import { derToRaw } from "../src/lib/webauthn";
import { seed as peopleSeed } from "../src/modules/people/seed";
import { call, db, json, seedModule, seedPeople, sessionFor } from "./helpers";

// Passkeys: a software device signs like a real one, so every check in lib/webauthn.ts runs against real signatures.

const PASSWORD = "correct-horse-battery";
const MISBAH = "usr_misbah"; // Member, no 2FA
const FARHAN = "usr_farhan"; // Admin with 2FA
const TANVIR = "usr_tanvir"; // Superadmin
const ORIGIN = new URL(env.APP_URL).origin;
const RP = new URL(env.APP_URL).hostname;

const utf8 = (s: string) => new TextEncoder().encode(s);
const join = (...parts: Uint8Array[]) => new Uint8Array(parts.flatMap((x) => [...x]));
const sha = async (data: Uint8Array) => new Uint8Array(await crypto.subtle.digest("SHA-256", data));

function rawToDer(raw: Uint8Array): Uint8Array {
  const int = (v: Uint8Array) => {
    let start = 0;
    while (start < 31 && v[start] === 0) start++;
    const body = v[start]! & 0x80 ? join(new Uint8Array([0]), v.subarray(start)) : v.subarray(start);
    return join(new Uint8Array([2, body.length]), body);
  };
  const body = join(int(raw.subarray(0, 32)), int(raw.subarray(32)));
  return join(new Uint8Array([0x30, body.length]), body);
}

interface Tweak {
  origin?: string;
  rpId?: string;
  type?: string;
  flags?: number;
  count?: number;
  crossOrigin?: boolean;
}

async function device(alg: -7 | -257 = -7) {
  const params = alg === -7 ? { name: "ECDSA", namedCurve: "P-256" } : { name: "RSASSA-PKCS1-v1_5", modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256" };
  const keys = (await crypto.subtle.generateKey(params, true, ["sign", "verify"])) as CryptoKeyPair;
  const credentialId = crypto.getRandomValues(new Uint8Array(32));
  const id = bytesToBase64Url(credentialId);
  const clientData = (type: string, challenge: string, t: Tweak) => utf8(JSON.stringify({ type: t.type ?? type, challenge, origin: t.origin ?? ORIGIN, crossOrigin: t.crossOrigin ?? false }));
  const header = async (flags: number, t: Tweak) => {
    const count = new Uint8Array(4);
    new DataView(count.buffer).setUint32(0, t.count ?? 0);
    return join(await sha(utf8(t.rpId ?? RP)), new Uint8Array([t.flags ?? flags]), count);
  };
  return {
    id,
    async register(options: PasskeyCreationOptions, t: Tweak = {}): Promise<PasskeyRegistration> {
      const data = join(await header(0x45, t), new Uint8Array(16), new Uint8Array([0, 32]), credentialId, new Uint8Array(77));
      return {
        id,
        publicKey: bytesToBase64Url(new Uint8Array((await crypto.subtle.exportKey("spki", keys.publicKey)) as ArrayBuffer)),
        algorithm: alg,
        authenticatorData: bytesToBase64Url(data),
        clientDataJSON: bytesToBase64Url(clientData("webauthn.create", options.challenge, t)),
        transports: ["internal"],
      };
    },
    async sign(challenge: string, t: Tweak = {}): Promise<PasskeyAssertion> {
      const data = await header(0x05, t);
      const client = clientData("webauthn.get", challenge, t);
      const raw = new Uint8Array(await crypto.subtle.sign(alg === -7 ? { name: "ECDSA", hash: "SHA-256" } : "RSASSA-PKCS1-v1_5", keys.privateKey, join(data, await sha(client))));
      return { id, authenticatorData: bytesToBase64Url(data), clientDataJSON: bytesToBase64Url(client), signature: bytesToBase64Url(alg === -7 ? rawToDer(raw) : raw), userHandle: null };
    },
  };
}
type Device = Awaited<ReturnType<typeof device>>;

const optionsFor = (as: string) => json<PasskeyCreationOptions>("POST", "/api/v1/me/passkeys/options", { as, body: { password: PASSWORD } });
const add = async (as: string, d: Device, t?: Tweak) => call("POST", "/api/v1/me/passkeys", { as, body: await d.register(await optionsFor(as), t) });
const challenge = async () => (await json<PasskeySignInOptions>("POST", "/api/auth/passkey/options")).challenge;
const signIn = (body: PasskeyAssertion) => call("POST", "/api/auth/passkey/sign-in", { body });
const cookieOf = (res: Response) => res.headers.getSetCookie().find((c) => c.startsWith("bb_session="))?.split(";")[0];
const list = (as: string) => json<Passkey[]>("GET", "/api/v1/me/passkeys", { as });

beforeAll(async () => {
  await seedPeople();
  await seedModule(peopleSeed);
});
beforeEach(async () => {
  await db().delete(schema.passkeys);
  await db().delete(schema.loginThrottle);
});

describe("signing in with a passkey", () => {
  it.each([[-7], [-257]] as const)("opens the app without email, password or 2FA code (algorithm %i)", async (alg) => {
    const d = await device(alg);
    expect((await add(FARHAN, d)).status).toBe(201);
    const res = await signIn(await d.sign(await challenge()));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ next: "done" });
    const me = await json<{ id: string }>("GET", "/api/v1/me", { cookie: cookieOf(res) });
    expect(me.id).toBe(FARHAN);
    // A normal page, so 2FA did not hold it back.
    expect((await call("GET", "/api/v1/people", { cookie: cookieOf(res) })).status).toBe(200);
    expect((await list(FARHAN))[0]?.lastUsedAt).not.toBeNull();
  });

  it("refuses an answer that is sent twice", async () => {
    const d = await device();
    await add(MISBAH, d);
    const answer = await d.sign(await challenge());
    expect((await signIn(answer)).status).toBe(200);
    expect((await signIn(answer)).status).toBe(400);
  });

  it("refuses anything not made for this app, now, by an unlocked device", async () => {
    const d = await device();
    await add(MISBAH, d);
    const c = await challenge();
    const cases: Record<string, PasskeyAssertion> = {
      "a fake site": await d.sign(c, { origin: "https://ops.big-matrix.com.evil.test" }),
      "another site's passkey": await d.sign(c, { rpId: "evil.test" }),
      "a registration answer": await d.sign(c, { type: "webauthn.create" }),
      "inside another site's frame": await d.sign(c, { crossOrigin: true }),
      "no fingerprint or PIN": await d.sign(c, { flags: 0x01 }),
      "nobody present": await d.sign(c, { flags: 0x04 }),
      "a challenge we did not make": await d.sign(bytesToBase64Url(utf8("a.99999999999999.b"))),
      "a challenge for adding a passkey": await d.sign((await optionsFor(MISBAH)).challenge),
      "someone else's key": { ...(await (await device()).sign(c)), id: d.id },
      "another person's handle": { ...(await d.sign(c)), userHandle: bytesToBase64Url(utf8(TANVIR)) },
      "broken data": { ...(await d.sign(c)), clientDataJSON: "AAAA" },
      "a broken signature": { ...(await d.sign(c)), signature: "MAYCAQECAQE" },
    };
    for (const [name, body] of Object.entries(cases)) {
      const res = await signIn(body);
      expect(res.status, name).toBe(400);
      expect(cookieOf(res), name).toBeUndefined();
    }
    // The same challenge still works for the real thing.
    expect((await signIn({ ...(await d.sign(c)), userHandle: bytesToBase64Url(utf8(MISBAH)) })).status).toBe(200);
  });

  it("refuses an expired challenge", async () => {
    const d = await device();
    await add(MISBAH, d);
    const { newChallenge, CHALLENGE_TTL_MS } = await import("../src/lib/webauthn");
    const real = Date.now;
    Date.now = () => real() - CHALLENGE_TTL_MS - 1000;
    const old = await newChallenge(env.AUTH_SECRET, "sign-in");
    Date.now = real;
    const res = await signIn(await d.sign(old));
    expect(res.status).toBe(400);
    expect(await res.text()).toContain("took too long");
  });

  it("refuses a device whose counter went back (a copied key)", async () => {
    const d = await device();
    await add(MISBAH, d, { count: 5 });
    expect((await signIn(await d.sign(await challenge(), { count: 6 }))).status).toBe(200);
    expect((await signIn(await d.sign(await challenge(), { count: 6 }))).status).toBe(400);
    expect((await signIn(await d.sign(await challenge(), { count: 7 }))).status).toBe(200);
  });

  it("does not open a deactivated account, and asks for a new password after a reset", async () => {
    const d = await device();
    await add(MISBAH, d);
    const set = (values: Partial<typeof schema.users.$inferInsert>) => db().update(schema.users).set(values).where(eq(schema.users.id, MISBAH));
    await set({ status: "deactivated" });
    expect((await signIn(await d.sign(await challenge()))).status).toBe(400);
    await set({ status: "active", mustChangePassword: true });
    const res = await signIn(await d.sign(await challenge()));
    expect(await res.json()).toEqual({ next: "change_password" });
    expect((await call("GET", "/api/v1/me", { cookie: cookieOf(res) })).status).not.toBe(200);
    await set({ mustChangePassword: false });
  });
});

describe("adding and managing passkeys", () => {
  it("needs a session and the password, and stops guessing", async () => {
    expect((await call("GET", "/api/v1/me/passkeys")).status).toBe(401);
    expect((await call("POST", "/api/v1/me/passkeys/options", { body: { password: PASSWORD } })).status).toBe(401);
    const wrong = () => call("POST", "/api/v1/me/passkeys/options", { as: MISBAH, body: { password: "nope" } });
    for (let i = 0; i < 4; i++) expect((await wrong()).status).toBe(400);
    expect((await wrong()).status).toBe(429);
    expect((await call("POST", "/api/v1/me/passkeys/options", { as: MISBAH, body: { password: PASSWORD } })).status).toBe(429);
  });

  it("keeps several, names and removes them, and tells the person by email", async () => {
    const [a, b] = [await device(), await device()];
    const first = (await (await add(MISBAH, a)).json()) as Passkey;
    await add(MISBAH, b);
    expect((await optionsFor(MISBAH)).exclude.map((x) => x.id).sort()).toEqual([a.id, b.id].sort());
    expect(await json<Passkey>("PATCH", `/api/v1/me/passkeys/${first.id}`, { as: MISBAH, body: { name: " My phone " } })).toMatchObject({ name: "My phone" });
    expect((await call("PATCH", `/api/v1/me/passkeys/${first.id}`, { as: MISBAH, body: { name: " " } })).status).toBe(400);
    // Someone else's passkey does not exist for you.
    expect((await call("PATCH", `/api/v1/me/passkeys/${first.id}`, { as: TANVIR, body: { name: "Mine" } })).status).toBe(404);
    expect((await call("DELETE", `/api/v1/me/passkeys/${first.id}`, { as: TANVIR })).status).toBe(404);

    expect((await call("DELETE", `/api/v1/me/passkeys/${first.id}`, { as: MISBAH })).status).toBe(204);
    expect(await list(MISBAH)).toHaveLength(1);
    expect((await signIn(await a.sign(await challenge()))).status).toBe(400);
    expect((await signIn(await b.sign(await challenge()))).status).toBe(200);
    const mail = (await db().select().from(schema.outbox).where(eq(schema.outbox.recipient, "misbah@big-matrix.com")).all()).map((m) => (m.payload as { subject: string }).subject);
    expect(mail).toEqual(expect.arrayContaining(["A passkey was added to your Big-Matrix Ops account", "A passkey was removed from your Big-Matrix Ops account"]));
  });

  it("refuses a passkey made for someone else, elsewhere, or sent twice, and more than ten", async () => {
    const d = await device();
    const mine = await optionsFor(MISBAH);
    const post = (as: string, body: PasskeyRegistration) => call("POST", "/api/v1/me/passkeys", { as, body });
    expect((await post(FARHAN, await d.register(mine))).status).toBe(400);
    expect((await post(MISBAH, await d.register(mine, { origin: "https://evil.test" }))).status).toBe(400);
    expect((await post(MISBAH, await d.register(mine, { flags: 0x41 }))).status).toBe(400);
    expect((await post(MISBAH, { ...(await d.register(mine)), algorithm: -8 })).status).toBe(400);
    expect((await post(MISBAH, await d.register(mine))).status).toBe(201);
    expect((await post(MISBAH, await d.register(mine))).status).toBe(400);
    expect((await post(FARHAN, await d.register(await optionsFor(FARHAN)))).status).toBe(409);
    for (let i = 1; i < 10; i++) expect((await add(MISBAH, await device())).status).toBe(201);
    expect((await call("POST", "/api/v1/me/passkeys/options", { as: MISBAH, body: { password: PASSWORD } })).status).toBe(409);
  });

  it("lets only a Superadmin remove someone else's, all at once", async () => {
    const d = await device();
    await add(MISBAH, d);
    const path = `/api/v1/users/${MISBAH}/passkeys`;
    for (const as of [MISBAH, FARHAN]) expect((await call("DELETE", path, { as })).status).toBe(403);
    expect(await json<PersonAccount>("GET", `/api/v1/users/${MISBAH}`, { as: TANVIR })).toMatchObject({ passkeyCount: 1 });
    expect(await json<PersonAccount>("DELETE", path, { as: TANVIR })).toMatchObject({ passkeyCount: 0 });
    expect((await call("DELETE", path, { as: TANVIR })).status).toBe(409);
    expect((await signIn(await d.sign(await challenge()))).status).toBe(400);
    const log = await json<Page<AuditEntry>>("GET", "/api/v1/audit-log?limit=50", { cookie: await sessionFor(TANVIR) });
    expect(log.items.map((e) => e.action)).toEqual(expect.arrayContaining(["account.passkey_added", "person.passkeys_removed"]));
  });
});

it("reads DER signatures with short and padded numbers", () => {
  const raw = new Uint8Array(64);
  raw[31] = 1;
  raw[32] = 0x80;
  expect(derToRaw(rawToDer(raw))).toEqual(raw);
  expect(() => derToRaw(base64UrlToBytes("MAYCAQECAg"))).toThrow();
});
