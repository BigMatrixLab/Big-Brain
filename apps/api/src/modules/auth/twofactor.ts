import { schema } from "@big-brain/db";
import type { ConfirmTwoFactorResult, EmailCodeSent, TwoFactorSetup } from "@big-brain/types";
import { confirmTwoFactorBody } from "@big-brain/validation";
import { eq } from "drizzle-orm";
import { Hono } from "hono";
import { isDev, type AppEnv } from "../../env";
import { auditInsert } from "../../common/audit";
import { conflict, invalid, rateLimited, unauthenticated } from "../../common/errors";
import { kickDispatcher, outboxEmail } from "../../common/notify";
import { requireViewer } from "../../common/session";
import { parseBody } from "../../common/validate";
import { decryptString, encryptString, safeEqual } from "../../lib/crypto";
import { hashRecoveryCode, newRecoveryCodes } from "../../lib/recovery-codes";
import { newTotpSecret, otpauthUrl, verifyTotp } from "../../lib/totp";
import { RESEND_SECONDS, assertNotLocked, clearFailures, emailCodeHash, maskEmail, newSignInCode, recordFailure } from "./helpers";

// Authenticator setup and recovery codes (docs/07-api, "Sign-in, password and 2FA").
// Admins and Superadmins without 2FA reach these routes: they are how they get it.

export const routes = new Hono<AppEnv>();

routes.post("/auth/two-factor/setup", async (c) => {
  const viewer = requireViewer(c, { allowMissingTwoFactor: true });
  const secret = newTotpSecret();
  const encrypted = await encryptString(c.env.TOTP_ENCRYPTION_KEY, secret);
  const now = Date.now();
  // The new secret only replaces the working one when the first code confirms it.
  await c.var.db
    .insert(schema.twoFactor)
    .values({ userId: viewer.id, secretEncrypted: null, pendingSecretEncrypted: encrypted, recoveryCodeHashes: [], updatedAt: now })
    .onConflictDoUpdate({ target: schema.twoFactor.userId, set: { pendingSecretEncrypted: encrypted } });
  return c.json<TwoFactorSetup>({ secret, otpauthUrl: otpauthUrl(secret, viewer.email) });
});

routes.post("/auth/two-factor/confirm", async (c) => {
  const db = c.var.db;
  const viewer = requireViewer(c, { allowMissingTwoFactor: true });
  const { code } = await parseBody(c, confirmTwoFactorBody);
  const tf = await db.select().from(schema.twoFactor).where(eq(schema.twoFactor.userId, viewer.id)).get();
  if (!tf?.pendingSecretEncrypted) conflict("This setup has expired. Start again to get a new QR code.");

  const key = `two-factor-confirm:${viewer.id}`;
  await assertNotLocked(db, [key]);
  const secret = await decryptString(c.env.TOTP_ENCRYPTION_KEY, tf.pendingSecretEncrypted);
  const devCode = isDev(c.env) ? c.env.DEV_FIXED_2FA_CODE : undefined;
  const ok = (devCode !== undefined && safeEqual(code, devCode)) || (await verifyTotp(secret, code));
  if (!ok) {
    if ((await recordFailure(db, key)) === null) rateLimited("Too many wrong codes. Try again in 15 minutes.", { retryAfterSeconds: 900 });
    invalid("That code is not right. Enter the newest code from the app.", { code: "That code is not right." });
  }

  const recoveryCodes = newRecoveryCodes();
  const hashes = await Promise.all(recoveryCodes.map(hashRecoveryCode));
  const now = Date.now();
  await db.batch([
    db
      .update(schema.twoFactor)
      .set({ secretEncrypted: tf.pendingSecretEncrypted, pendingSecretEncrypted: null, recoveryCodeHashes: hashes, updatedAt: now })
      .where(eq(schema.twoFactor.userId, viewer.id)),
    // Admins and Superadmins also get email codes as a fallback; Members use the app only.
    db
      .update(schema.users)
      .set({ twoFactorEnabled: true, twoFactorEmailEnabled: viewer.level !== "member", updatedAt: now })
      .where(eq(schema.users.id, viewer.id)),
    clearFailures(db, key),
  ]);
  return c.json<ConfirmTwoFactorResult>({ recoveryCodes });
});

// ----- Email codes as the second step -----
// The other way to turn on 2FA: a 6-digit code sent to the account email each time you sign in. Setting it up proves
// the inbox works: we email a code now, and the method turns on when it is typed back. No app and no recovery codes.

routes.post("/auth/two-factor/email/send", async (c) => {
  const db = c.var.db;
  const viewer = requireViewer(c, { allowMissingTwoFactor: true });
  const session = c.var.session;
  if (!session) unauthenticated();
  const row = await db.select().from(schema.sessions).where(eq(schema.sessions.id, session.id)).get();
  if (!row) unauthenticated();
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
    outboxEmail(
      db,
      viewer.email,
      "Your Big-Matrix Ops sign-in code",
      `Your sign-in code is ${code}. Type it in Big-Matrix Ops to turn on email codes for two-step sign-in. It works for 10 minutes. If you did not ask for this, ignore this email.\n`,
      now,
    ),
  ]);
  kickDispatcher(c.env, c.executionCtx);
  return c.json<EmailCodeSent>({ sentTo: maskEmail(viewer.email), resendInSeconds: RESEND_SECONDS });
});

routes.post("/auth/two-factor/email/confirm", async (c) => {
  const db = c.var.db;
  const viewer = requireViewer(c, { allowMissingTwoFactor: true });
  const session = c.var.session;
  if (!session) unauthenticated();
  const { code } = await parseBody(c, confirmTwoFactorBody);
  const row = await db.select().from(schema.sessions).where(eq(schema.sessions.id, session.id)).get();
  if (!row) unauthenticated();

  const key = `two-factor-email-confirm:${viewer.id}`;
  await assertNotLocked(db, [key]);
  const now = Date.now();
  const live = Boolean(row.emailCodeHash) && (row.emailCodeExpiresAt ?? 0) > now;
  const devCode = isDev(c.env) ? c.env.DEV_FIXED_2FA_CODE : undefined;
  const ok = (devCode !== undefined && safeEqual(code, devCode)) || (live && safeEqual(await emailCodeHash(row.id, code), row.emailCodeHash ?? ""));
  if (!ok) {
    if ((await recordFailure(db, key)) === null) rateLimited("Too many wrong codes. Try again in 15 minutes.", { retryAfterSeconds: 900 });
    invalid(live ? "That code is not right. Check the newest email." : "That code has expired. Ask for a new one.", { code: "That code is not right." });
  }
  await db.batch([
    db.update(schema.users).set({ twoFactorEnabled: true, twoFactorEmailEnabled: true, updatedAt: now }).where(eq(schema.users.id, viewer.id)),
    db.update(schema.sessions).set({ emailCodeHash: null, emailCodeExpiresAt: null }).where(eq(schema.sessions.id, row.id)),
    clearFailures(db, key),
  ]);
  return c.json({ ok: true });
});

routes.post("/auth/two-factor/recovery-codes", async (c) => {
  const db = c.var.db;
  const viewer = requireViewer(c, { allowMissingTwoFactor: true });
  if (!viewer.twoFactorEnabled) conflict("Set up 2FA first. Recovery codes come with it.");
  const app = await db.select({ secret: schema.twoFactor.secretEncrypted }).from(schema.twoFactor).where(eq(schema.twoFactor.userId, viewer.id)).get();
  // Email codes only: there is nothing to recover, and no row to keep codes in.
  if (!app?.secret) conflict("Recovery codes come with the authenticator app. With email codes you need none.");
  const user = await db.select({ name: schema.users.name }).from(schema.users).where(eq(schema.users.id, viewer.id)).get();
  if (!user) unauthenticated();
  const codes = newRecoveryCodes();
  await db.batch([
    db
      .update(schema.twoFactor)
      .set({ recoveryCodeHashes: await Promise.all(codes.map(hashRecoveryCode)), updatedAt: Date.now() })
      .where(eq(schema.twoFactor.userId, viewer.id)),
    auditInsert(db, c, {
      actorId: viewer.id,
      action: "account.recovery_codes_regenerated",
      target: { type: "person", id: viewer.id, label: user.name },
      details: "Old codes stopped working",
    }),
  ]);
  return c.json({ codes });
});
