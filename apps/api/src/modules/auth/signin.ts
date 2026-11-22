import { schema, type Db } from "@big-brain/db";
import type { EmailCodeSent, SignInResult, TwoFactorMethod } from "@big-brain/types";
import { signInBody, verifyTwoFactorBody } from "@big-brain/validation";
import { eq } from "drizzle-orm";
import type { BatchItem } from "drizzle-orm/batch";
import { Hono } from "hono";
import { isDev, type AppEnv } from "../../env";
import { invalid, rateLimited, unauthenticated } from "../../common/errors";
import { kickDispatcher, outboxEmail } from "../../common/notify";
import { clearSessionCookie, newSession, promoteSession, requirePending, setSessionCookie } from "../../common/session";
import { parseBody } from "../../common/validate";
import { decryptString, safeEqual } from "../../lib/crypto";
import { verifyPassword } from "../../lib/password";
import { hashRecoveryCode } from "../../lib/recovery-codes";
import { verifyTotp } from "../../lib/totp";
import {
  LOCK_MS,
  MAX_TRIES,
  RESEND_SECONDS,
  assertNotLocked,
  clearFailures,
  deviceItems,
  emailCodeHash,
  failSignIn,
  isTrustedDevice,
  lockKey,
  maskEmail,
  newSignInCode,
  refreshSessionCookie,
  runBatch,
  signInKeys,
  trustDevice,
  trustVersion,
} from "./helpers";

// Sign-in, the second step and sign-out (docs/07-api, "Sign-in, password and 2FA").

export const routes = new Hono<AppEnv>();

/** Verified against when the email is unknown, so timing does not reveal which accounts exist. */
const DUMMY_HASH = "pbkdf2-sha256$1000$AAAAAAAAAAAAAAAAAAAAAA$AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA";

type UserRow = typeof schema.users.$inferSelect;

async function loadUser(db: Db, id: string): Promise<UserRow> {
  const user = await db.select().from(schema.users).where(eq(schema.users.id, id)).get();
  if (!user) unauthenticated("Your sign-in expired. Sign in again.");
  return user;
}

/** An active session straight away (no second step needed). */
async function startActiveSession(db: Db, c: Parameters<typeof newSession>[1], user: UserRow): Promise<void> {
  const session = await newSession(db, c, user.id, "active");
  const device = await deviceItems(db, c, user);
  await runBatch(db, [session.insert, db.update(schema.users).set({ lastActiveAt: Date.now() }).where(eq(schema.users.id, user.id)), ...device.items]);
  setSessionCookie(c, session.token, "active");
  if (device.emailed) kickDispatcher(c.env, c.executionCtx);
}

routes.get("/auth/session", (c) => c.json({ signedIn: c.var.session?.stage === "active" && c.var.viewer !== null }));

routes.post("/auth/sign-in", async (c) => {
  const db = c.var.db;
  const body = await parseBody(c, signInBody);
  const keys = signInKeys(c, body.email);
  await assertNotLocked(db, keys.ip ? [keys.account, keys.ip] : [keys.account]);

  const user = await db.select().from(schema.users).where(eq(schema.users.email, body.email)).get();
  const usable = user !== undefined && user.status === "active" && user.passwordHash !== null;
  const matches = await verifyPassword(body.password, usable ? user.passwordHash! : DUMMY_HASH, c.env.PASSWORD_PEPPER);
  if (!usable || !matches) return failSignIn(db, keys);
  await clearFailures(db, keys.account);

  // Temporary password: works once and for 24 hours, then the person must choose their own.
  if (user.mustChangePassword) {
    if (!user.tempPasswordExpiresAt || user.tempPasswordExpiresAt < Date.now()) {
      invalid("This temporary password was already used or has expired. Ask a Superadmin for a new one.");
    }
    // With 2FA on, the second step still comes first; verify then moves on to choosing a password.
    if (!user.twoFactorEnabled) {
      const session = await newSession(db, c, user.id, "change_password");
      await db.batch([session.insert, db.update(schema.users).set({ tempPasswordExpiresAt: 0 }).where(eq(schema.users.id, user.id))]);
      setSessionCookie(c, session.token, "change_password");
      return c.json<SignInResult>({ next: "change_password" });
    }
  }

  if (user.twoFactorEnabled) {
    const tf = await db.select().from(schema.twoFactor).where(eq(schema.twoFactor.userId, user.id)).get();
    // A temporary password never skips the second step, even on a trusted device.
    if (user.mustChangePassword || !(await isTrustedDevice(c, user.id, trustVersion(tf?.updatedAt, user.passwordChangedAt)))) {
      const session = await newSession(db, c, user.id, "two_factor");
      await session.insert;
      setSessionCookie(c, session.token, "two_factor");
      const methods: TwoFactorMethod[] = [];
      if (tf?.secretEncrypted) methods.push("app");
      if (user.twoFactorEmailEnabled) methods.push("email");
      return c.json<SignInResult>({ next: "two_factor", methods: methods.length ? methods : ["app"] });
    }
  }

  await startActiveSession(db, c, user);
  return c.json<SignInResult>({ next: "done" });
});

routes.post("/auth/two-factor/verify", async (c) => {
  const db = c.var.db;
  const { session, viewer } = requirePending(c, "two_factor");
  const body = await parseBody(c, verifyTwoFactorBody);
  const row = await db.select().from(schema.sessions).where(eq(schema.sessions.id, session.id)).get();
  if (!row) unauthenticated("Your sign-in expired. Sign in again.");
  const user = await loadUser(db, viewer.id);
  const tf = await db.select().from(schema.twoFactor).where(eq(schema.twoFactor.userId, user.id)).get();
  const now = Date.now();

  let ok = false;
  let remainingRecovery: string[] | null = null;
  const devCode = isDev(c.env) ? c.env.DEV_FIXED_2FA_CODE : undefined;
  if (body.method !== "recovery" && devCode && safeEqual(body.code, devCode)) {
    ok = true;
  } else if (body.method === "app") {
    if (tf?.secretEncrypted) ok = await verifyTotp(await decryptString(c.env.TOTP_ENCRYPTION_KEY, tf.secretEncrypted), body.code);
  } else if (body.method === "email") {
    if (user.twoFactorEmailEnabled && row.emailCodeHash && (row.emailCodeExpiresAt ?? 0) > now) {
      ok = safeEqual(await emailCodeHash(row.id, body.code), row.emailCodeHash);
    }
  } else if (tf) {
    const hash = await hashRecoveryCode(body.code);
    if (tf.recoveryCodeHashes.includes(hash)) {
      ok = true;
      remainingRecovery = tf.recoveryCodeHashes.filter((h) => h !== hash);
    }
  }

  if (!ok) {
    const failed = row.failedCodes + 1;
    if (failed >= MAX_TRIES) {
      await db.delete(schema.sessions).where(eq(schema.sessions.id, row.id));
      await lockKey(db, `account:${user.email}`);
      clearSessionCookie(c);
      rateLimited("Too many wrong codes. Sign in again in 15 minutes.", { retryAfterSeconds: LOCK_MS / 1000 });
    }
    await db.update(schema.sessions).set({ failedCodes: failed }).where(eq(schema.sessions.id, row.id));
    const message = body.method === "recovery" ? "That recovery code is not right, or it was already used." : "That code is not right.";
    invalid(message, { attemptsLeft: MAX_TRIES - failed });
  }

  // Signed in with a temporary password: the second step passed, now a new password is required.
  if (user.mustChangePassword) {
    const items: BatchItem<"sqlite">[] = [
      promoteSession(db, row.id, "change_password"),
      db.update(schema.sessions).set({ failedCodes: 0, emailCodeHash: null, emailCodeExpiresAt: null }).where(eq(schema.sessions.id, row.id)),
      db.update(schema.users).set({ tempPasswordExpiresAt: 0 }).where(eq(schema.users.id, user.id)),
    ];
    if (remainingRecovery) items.push(db.update(schema.twoFactor).set({ recoveryCodeHashes: remainingRecovery, updatedAt: now }).where(eq(schema.twoFactor.userId, user.id)));
    await runBatch(db, items);
    refreshSessionCookie(c, "change_password");
    return c.json<SignInResult>({ next: "change_password" });
  }

  const device = await deviceItems(db, c, user);
  const items: BatchItem<"sqlite">[] = [
    promoteSession(db, row.id, "active"),
    db.update(schema.sessions).set({ failedCodes: 0, emailCodeHash: null, emailCodeExpiresAt: null }).where(eq(schema.sessions.id, row.id)),
    db.update(schema.users).set({ lastActiveAt: now }).where(eq(schema.users.id, user.id)),
    ...device.items,
  ];
  if (remainingRecovery) items.push(db.update(schema.twoFactor).set({ recoveryCodeHashes: remainingRecovery, updatedAt: now }).where(eq(schema.twoFactor.userId, user.id)));
  await runBatch(db, items);
  refreshSessionCookie(c, "active");
  if (body.rememberDevice) {
    // A recovery code changes the version (updatedAt), so trust is tied to the codes left after this sign-in.
    await trustDevice(c, user.id, trustVersion(remainingRecovery ? now : tf?.updatedAt, user.passwordChangedAt));
  }
  if (device.emailed) kickDispatcher(c.env, c.executionCtx);
  return c.json<SignInResult>({ next: "done" });
});

routes.post("/auth/two-factor/send-email-code", async (c) => {
  const db = c.var.db;
  const { session, viewer } = requirePending(c, "two_factor");
  const user = await loadUser(db, viewer.id);
  if (!user.twoFactorEmailEnabled) invalid("Email codes are not turned on for your account. Use your app or a recovery code.");
  const row = await db.select().from(schema.sessions).where(eq(schema.sessions.id, session.id)).get();
  if (!row) unauthenticated("Your sign-in expired. Sign in again.");
  const now = Date.now();
  if (row.emailCodeSentAt && now - row.emailCodeSentAt < RESEND_SECONDS * 1000) {
    const wait = Math.ceil((RESEND_SECONDS * 1000 - (now - row.emailCodeSentAt)) / 1000);
    rateLimited(`Wait ${wait} seconds before asking for another code.`, { retryAfterSeconds: wait });
  }
  const code = newSignInCode();
  await db.batch([
    db
      .update(schema.sessions)
      .set({ emailCodeHash: await emailCodeHash(row.id, code), emailCodeExpiresAt: now + 10 * 60_000, emailCodeSentAt: now })
      .where(eq(schema.sessions.id, row.id)),
    outboxEmail(db, user.email, "Your Big-Matrix Ops sign-in code", `Your sign-in code is ${code}. It works for 10 minutes. If you did not try to sign in, change your password.\n`, now),
  ]);
  kickDispatcher(c.env, c.executionCtx);
  return c.json<EmailCodeSent>({ sentTo: maskEmail(user.email), resendInSeconds: RESEND_SECONDS });
});

routes.post("/auth/sign-out", async (c) => {
  // Also cancels a pending sign-in, so no stage check: whatever session this cookie holds ends.
  const session = c.var.session;
  if (session) await c.var.db.delete(schema.sessions).where(eq(schema.sessions.id, session.id));
  clearSessionCookie(c);
  return c.json({ ok: true });
});
