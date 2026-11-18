import { schema } from "@big-brain/db";
import type { ConfirmTwoFactorResult, TwoFactorSetup } from "@big-brain/types";
import { confirmTwoFactorBody } from "@big-brain/validation";
import { eq } from "drizzle-orm";
import { Hono } from "hono";
import { isDev, type AppEnv } from "../../env";
import { auditInsert } from "../../common/audit";
import { conflict, invalid, rateLimited, unauthenticated } from "../../common/errors";
import { requireViewer } from "../../common/session";
import { parseBody } from "../../common/validate";
import { decryptString, encryptString, safeEqual } from "../../lib/crypto";
import { hashRecoveryCode, newRecoveryCodes } from "../../lib/recovery-codes";
import { newTotpSecret, otpauthUrl, verifyTotp } from "../../lib/totp";
import { assertNotLocked, clearFailures, recordFailure } from "./helpers";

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

routes.post("/auth/two-factor/recovery-codes", async (c) => {
  const db = c.var.db;
  const viewer = requireViewer(c, { allowMissingTwoFactor: true });
  if (!viewer.twoFactorEnabled) conflict("Set up 2FA first. Recovery codes come with it.");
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
