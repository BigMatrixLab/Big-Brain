import { schema, type Db } from "@big-brain/db";
import { MAX_PASSKEYS, type Passkey, type PasskeyCreationOptions, type PasskeySignInOptions, type SignInResult } from "@big-brain/types";
import { passkeyAssertionBody, passkeyNameBody, passkeyOptionsBody, passkeyRegistrationBody } from "@big-brain/validation";
import { and, desc, eq, isNull } from "drizzle-orm";
import { Hono, type Context } from "hono";
import { auditInsert } from "../../common/audit";
import { conflict, invalid, notFound, rateLimited, unauthenticated } from "../../common/errors";
import { kickDispatcher, outboxEmail } from "../../common/notify";
import { clientIp } from "../../common/proxy";
import { newSession, requireViewer, setSessionCookie } from "../../common/session";
import { parseBody } from "../../common/validate";
import { isDev, type AppEnv, type Env } from "../../env";
import { bytesToBase64Url } from "../../lib/crypto";
import { newId } from "../../lib/ids";
import { verifyPassword } from "../../lib/password";
import { ALGORITHMS, newChallenge, verifyAssertion, verifyRegistration, WebAuthnError, type RelyingParty, type UsedChallenge } from "../../lib/webauthn";
import { parseUserAgent, sessionWords } from "../people/ua";
import { assertNotLocked, clearFailures, deviceItems, recordFailure, runBatch } from "./helpers";

// Passkeys (docs/07-api, "Passkeys"; decision 0023). A passkey replaces the email, the password and the 2FA code:
// it proves the person has the device and unlocked it. Superadmins remove someone else's in people/accounts.ts.
export const routes = new Hono<AppEnv>();

const p = schema.passkeys;
const own = { allowMissingTwoFactor: true } as const;
const SIGN_IN = "sign-in";
const IP_MAX_TRIES = 30;

/** Passkey makers that say who they are, for a first name such as "iCloud Keychain". */
const MAKERS: Record<string, string> = {
  "ea9b8d664d011d213ce4b6b48cb575d4": "Google Password Manager",
  fbfc3007154e4ecc8c0b6e020557d7bd: "iCloud Keychain",
  "08987058cadc4b81b6e130de50dcbe96": "Windows Hello",
  "9ddd1817af5a4672a2b53e3dd95000a9": "Windows Hello",
  "6028b017b1d44c02b4b3afcdafc96bb2": "Windows Hello",
  bada5566a7aa401fbd9645619a55120d: "1Password",
  d548826e79b4db40a3d811116f7e8349: "Bitwarden",
};

/** Passkeys belong to the app's own address, never to whatever host the request came in on. */
function relyingParty(env: Env): RelyingParty {
  const app = new URL(env.APP_URL);
  const origins = [app.origin];
  if (isDev(env) && env.DEV_WEB_ORIGIN) origins.push(env.DEV_WEB_ORIGIN);
  return { id: app.hostname, origins };
}

const userHandle = (userId: string) => bytesToBase64Url(new TextEncoder().encode(userId));
const live = (userId: string) => and(eq(p.userId, userId), isNull(p.removedAt));

const toPasskey = (row: typeof p.$inferSelect): Passkey => ({
  id: row.id,
  name: row.name,
  createdAt: new Date(row.createdAt).toISOString(),
  lastUsedAt: row.lastUsedAt === null ? null : new Date(row.lastUsedAt).toISOString(),
  synced: row.synced,
});

/** False when this challenge was used before. */
async function useChallenge(db: Db, challenge: UsedChallenge): Promise<boolean> {
  const rows = await db.insert(schema.passkeyChallenges).values({ challengeHash: challenge.hash, expiresAt: challenge.expiresAt }).onConflictDoNothing().returning().all();
  return rows.length > 0;
}

async function findOwn(c: Context<AppEnv>, userId: string) {
  return (await c.var.db.select().from(p).where(and(eq(p.id, c.req.param("id") ?? ""), live(userId))).get()) ?? notFound("That passkey");
}

// ---------- Signing in ----------

/** Writes nothing: the sign-in page asks for this as it opens. */
routes.post("/auth/passkey/options", async (c) => {
  return c.json<PasskeySignInOptions>({ challenge: await newChallenge(c.env.AUTH_SECRET, SIGN_IN), rpId: relyingParty(c.env).id });
});

routes.post("/auth/passkey/sign-in", async (c) => {
  const db = c.var.db;
  const input = await parseBody(c, passkeyAssertionBody);
  const ip = clientIp(c);
  const key = ip ? `passkey-ip:${ip}` : null;
  if (key) await assertNotLocked(db, [key]);
  const fail = async (message: string): Promise<never> => {
    if (key) await recordFailure(db, key, IP_MAX_TRIES);
    return invalid(message);
  };

  const found = await db
    .select({ passkey: p, user: schema.users })
    .from(p)
    .innerJoin(schema.users, eq(schema.users.id, p.userId))
    .where(and(eq(p.credentialId, input.id), isNull(p.removedAt)))
    .get();
  if (!found || found.user.status !== "active") return fail("That passkey does not open an account here. Use another one, or your password.");
  const { passkey, user } = found;
  if (input.userHandle !== null && input.userHandle !== userHandle(user.id)) return fail("That passkey could not be checked. Try again, or use your password.");

  let result: Awaited<ReturnType<typeof verifyAssertion>>;
  try {
    result = await verifyAssertion(input, passkey, relyingParty(c.env), c.env.AUTH_SECRET, SIGN_IN);
  } catch (error) {
    if (!(error instanceof WebAuthnError)) throw error;
    if (error.message === "expired") return invalid("That took too long. Try your passkey again.");
    return fail("That passkey could not be checked. Try again, or use your password.");
  }
  if (!(await useChallenge(db, result.challenge))) return fail("That passkey could not be checked. Try again, or use your password.");

  const now = Date.now();
  const used = db.update(p).set({ lastUsedAt: now, signCount: result.signCount }).where(eq(p.id, passkey.id));
  // A Superadmin issued a temporary password: choosing a new one still comes first.
  if (user.mustChangePassword) {
    const session = await newSession(db, c, user.id, "change_password");
    await db.batch([session.insert, used]);
    setSessionCookie(c, session.token, "change_password");
    return c.json<SignInResult>({ next: "change_password" });
  }
  const session = await newSession(db, c, user.id, "active");
  const device = await deviceItems(db, c, user);
  await runBatch(db, [session.insert, used, db.update(schema.users).set({ lastActiveAt: now }).where(eq(schema.users.id, user.id)), ...device.items]);
  setSessionCookie(c, session.token, "active");
  if (device.emailed) kickDispatcher(c.env, c.executionCtx);
  return c.json<SignInResult>({ next: "done" });
});

// ---------- Your own passkeys (Settings, Security) ----------

routes.get("/v1/me/passkeys", async (c) => {
  const viewer = requireViewer(c, own);
  const rows = await c.var.db.select().from(p).where(live(viewer.id)).orderBy(desc(p.createdAt)).all();
  return c.json<Passkey[]>(rows.map(toPasskey));
});

/** The first step of adding one. Asks for the password, so an open browser someone else picked up cannot add theirs. */
routes.post("/v1/me/passkeys/options", async (c) => {
  const viewer = requireViewer(c, own);
  const db = c.var.db;
  const { password } = await parseBody(c, passkeyOptionsBody);
  const user = await db.select().from(schema.users).where(eq(schema.users.id, viewer.id)).get();
  if (!user?.passwordHash) return unauthenticated();
  // The same count as changing the password, so this is not a second place to guess it.
  const key = `change-password:${user.id}`;
  await assertNotLocked(db, [key]);
  if (!(await verifyPassword(password, user.passwordHash, c.env.PASSWORD_PEPPER))) {
    if ((await recordFailure(db, key)) === null) rateLimited("Too many wrong passwords. Try again in 15 minutes.", { retryAfterSeconds: 900 });
    const message = "That is not your password. Check it and try again.";
    invalid(message, { password: message });
  }
  await clearFailures(db, key);
  const rows = await db.select().from(p).where(live(viewer.id)).all();
  if (rows.length >= MAX_PASSKEYS) conflict(`You have ${MAX_PASSKEYS} passkeys, the most an account can have. Remove one first.`);
  return c.json<PasskeyCreationOptions>({
    challenge: await newChallenge(c.env.AUTH_SECRET, `add:${viewer.id}`),
    rpId: relyingParty(c.env).id,
    rpName: "Big-Matrix Ops",
    user: { id: userHandle(viewer.id), name: viewer.email, displayName: viewer.name },
    algorithms: [...ALGORITHMS],
    exclude: rows.map((r) => ({ id: r.credentialId, transports: r.transports })),
  });
});

routes.post("/v1/me/passkeys", async (c) => {
  const viewer = requireViewer(c, own);
  const db = c.var.db;
  const input = await parseBody(c, passkeyRegistrationBody);
  let result: Awaited<ReturnType<typeof verifyRegistration>>;
  try {
    result = await verifyRegistration(input, relyingParty(c.env), c.env.AUTH_SECRET, `add:${viewer.id}`);
  } catch (error) {
    if (!(error instanceof WebAuthnError)) throw error;
    return invalid(error.message === "expired" ? "That took too long. Start again." : "That passkey could not be checked. Start again.");
  }
  if (!(await useChallenge(db, result.challenge))) invalid("That passkey could not be checked. Start again.");
  if (await db.select({ id: p.id }).from(p).where(eq(p.credentialId, input.id)).get()) conflict("That passkey was added before. Start again to make a new one.");
  const now = Date.now();
  const device = sessionWords(parseUserAgent(c.req.header("user-agent")));
  const row: typeof p.$inferSelect = {
    id: newId("pky", now),
    userId: viewer.id,
    credentialId: input.id,
    publicKey: input.publicKey,
    algorithm: input.algorithm,
    signCount: result.signCount,
    transports: input.transports,
    synced: result.synced,
    name: MAKERS[result.aaguid] ?? device,
    createdAt: now,
    lastUsedAt: null,
    removedAt: null,
    removedBy: null,
  };
  await db.batch([
    db.insert(p).values(row),
    auditInsert(db, c, { actorId: viewer.id, action: "account.passkey_added", target: { type: "person", id: viewer.id, label: viewer.name }, details: `${row.name}, added in ${device}`, metadata: { passkeyId: row.id } }),
    outboxEmail(
      db,
      viewer.email,
      "A passkey was added to your Big-Matrix Ops account",
      `Hi ${viewer.name},\n\nA passkey (${row.name}) was just added to your account in ${device}. It can sign in without your password.\n\nIf this was not you, remove it in Settings, Security, change your password and tell a Superadmin.\n`,
      now,
    ),
  ]);
  kickDispatcher(c.env, c.executionCtx);
  return c.json<Passkey>(toPasskey(row), 201);
});

routes.patch("/v1/me/passkeys/:id", async (c) => {
  const viewer = requireViewer(c, own);
  const { name } = await parseBody(c, passkeyNameBody);
  const row = await findOwn(c, viewer.id);
  await c.var.db.update(p).set({ name }).where(eq(p.id, row.id));
  return c.json<Passkey>(toPasskey({ ...row, name }));
});

routes.delete("/v1/me/passkeys/:id", async (c) => {
  const viewer = requireViewer(c, own);
  const db = c.var.db;
  const row = await findOwn(c, viewer.id);
  const now = Date.now();
  await db.batch([
    db.update(p).set({ removedAt: now, removedBy: viewer.id }).where(eq(p.id, row.id)),
    auditInsert(db, c, { actorId: viewer.id, action: "account.passkey_removed", target: { type: "person", id: viewer.id, label: viewer.name }, details: row.name, metadata: { passkeyId: row.id } }),
    outboxEmail(
      db,
      viewer.email,
      "A passkey was removed from your Big-Matrix Ops account",
      `Hi ${viewer.name},\n\nThe passkey ${row.name} was just removed from your account and can no longer sign in.\n\nIf this was not you, change your password and tell a Superadmin.\n`,
      now,
    ),
  ]);
  kickDispatcher(c.env, c.executionCtx);
  return c.body(null, 204);
});
