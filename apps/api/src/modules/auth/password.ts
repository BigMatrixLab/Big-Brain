import { schema, type Db } from "@big-brain/db";
import type { ResetTokenInfo } from "@big-brain/types";
import { changePasswordBody, forgotPasswordBody, resetPasswordBody, tokenBody } from "@big-brain/validation";
import { and, eq, gt, isNull, ne } from "drizzle-orm";
import type { BatchItem } from "drizzle-orm/batch";
import { Hono } from "hono";
import type { AppEnv } from "../../env";
import { activityItems } from "../../common/activity";
import { auditInsert } from "../../common/audit";
import { HttpError, invalid, rateLimited, unauthenticated } from "../../common/errors";
import { kickDispatcher, outboxEmail } from "../../common/notify";
import { endAllSessions, promoteSession, requirePending, requireViewer } from "../../common/session";
import { parseBody } from "../../common/validate";
import { randomToken, sha256Hex } from "../../lib/crypto";
import { hashPassword, passwordProblem, verifyPassword } from "../../lib/password";
import { newId } from "../../lib/ids";
import { appLink, assertNotLocked, clearFailures, deviceItems, maskEmail, recordFailure, refreshSessionCookie, runBatch } from "./helpers";

// Forgot password, reset by link, and change password (docs/07-api, "Sign-in, password and 2FA").

export const routes = new Hono<AppEnv>();

const RESET_TTL_MS = 60 * 60 * 1000;
/** One reset email per account per minute, so the form cannot be used to flood an inbox. */
const RESET_COOLDOWN_MS = 60 * 1000;

const iterations = (env: AppEnv["Bindings"]) => Number(env.PBKDF2_ITERATIONS ?? 20000);

routes.post("/auth/forgot-password", async (c) => {
  const db = c.var.db;
  const { email } = await parseBody(c, forgotPasswordBody);
  const user = await db.select().from(schema.users).where(eq(schema.users.email, email)).get();
  if (user && user.status === "active" && user.passwordHash) {
    const now = Date.now();
    const recent = await db
      .select({ createdAt: schema.passwordResetTokens.createdAt })
      .from(schema.passwordResetTokens)
      .where(and(eq(schema.passwordResetTokens.userId, user.id), gt(schema.passwordResetTokens.createdAt, now - RESET_COOLDOWN_MS)))
      .get();
    if (!recent) {
      const token = randomToken();
      const activity = await activityItems(db, c.env, {
        event: "people.password_reset_requested",
        actorId: user.id,
        text: "asked for a password reset",
        place: "People",
        link: `/people/view/?id=${encodeURIComponent(user.id)}`,
        at: now,
      });
      await db.batch([
        db.insert(schema.passwordResetTokens).values({ id: newId("prt", now), userId: user.id, tokenHash: await sha256Hex(token), expiresAt: now + RESET_TTL_MS, createdAt: now }),
        outboxEmail(
          db,
          user.email,
          "Reset your Big-Matrix Ops password",
          `Hi ${user.name},\n\nSomeone asked to reset the password for your Big-Matrix Ops account. Open this link within 1 hour to choose a new one:\n\n${appLink(c.env, "/reset-password/", token)}\n\nIf you did not ask for this, ignore this email. Your password stays the same.\n`,
          now,
        ),
        ...activity,
      ]);
      kickDispatcher(c.env, c.executionCtx);
    }
  }
  // Same answer whether or not the account exists.
  return c.json({ ok: true });
});

async function liveResetToken(db: Db, token: string) {
  const row = await db
    .select({ t: schema.passwordResetTokens, u: schema.users })
    .from(schema.passwordResetTokens)
    .innerJoin(schema.users, eq(schema.users.id, schema.passwordResetTokens.userId))
    .where(eq(schema.passwordResetTokens.tokenHash, await sha256Hex(token)))
    .get();
  if (!row || row.t.usedAt !== null || row.t.expiresAt < Date.now() || row.u.status !== "active") {
    throw new HttpError("not_found", "This reset link has expired or was already used.", 404);
  }
  return row;
}

routes.post("/auth/reset-password/check", async (c) => {
  const { token } = await parseBody(c, tokenBody);
  const { u } = await liveResetToken(c.var.db, token);
  return c.json<ResetTokenInfo>({ email: maskEmail(u.email) });
});

routes.post("/auth/reset-password", async (c) => {
  const db = c.var.db;
  const body = await parseBody(c, resetPasswordBody);
  const { t, u } = await liveResetToken(db, body.token);
  const problem = passwordProblem(body.password);
  if (problem) invalid(problem, { password: problem });
  const now = Date.now();
  await db.batch([
    db
      .update(schema.users)
      .set({
        passwordHash: await hashPassword(body.password, c.env.PASSWORD_PEPPER, iterations(c.env)),
        mustChangePassword: false,
        tempPasswordExpiresAt: null,
        passwordChangedAt: now,
        updatedAt: now,
      })
      .where(eq(schema.users.id, u.id)),
    // Every outstanding reset link for this person stops working, not only the one used.
    db.update(schema.passwordResetTokens).set({ usedAt: now }).where(and(eq(schema.passwordResetTokens.userId, u.id), isNull(schema.passwordResetTokens.usedAt))),
    endAllSessions(db, u.id),
    clearFailures(db, `account:${u.email}`),
    auditInsert(db, c, {
      actorId: u.id,
      action: "account.password_changed",
      target: { type: "person", id: u.id, label: u.name },
      details: "Reset their password from an emailed link. Signed out everywhere",
      metadata: { tokenId: t.id },
    }),
  ]);
  return c.json({ ok: true });
});

routes.post("/auth/change-password", async (c) => {
  const db = c.var.db;
  const body = await parseBody(c, changePasswordBody);
  const forced = body.current === undefined;
  const { session, viewer } = forced ? requirePending(c, "change_password") : { session: c.var.session, viewer: requireViewer(c, { allowMissingTwoFactor: true }) };
  if (!session) unauthenticated();
  const user = await db.select().from(schema.users).where(eq(schema.users.id, viewer.id)).get();
  if (!user?.passwordHash) unauthenticated();

  const message = (field: "current" | "next", text: string): never => invalid(text, { [field]: text });
  if (!forced) {
    const key = `change-password:${user.id}`;
    await assertNotLocked(db, [key]);
    if (!(await verifyPassword(body.current!, user.passwordHash, c.env.PASSWORD_PEPPER))) {
      const left = await recordFailure(db, key);
      if (left === null) rateLimited("Too many wrong passwords. Try again in 15 minutes.", { retryAfterSeconds: 900 });
      message("current", "That is not your current password. Check it and try again.");
    }
    await clearFailures(db, key);
  }
  const problem = passwordProblem(body.next);
  if (problem) message("next", problem);
  // The temporary (or current) password cannot be reused as the new one.
  if (await verifyPassword(body.next, user.passwordHash, c.env.PASSWORD_PEPPER)) message("next", "Choose a password you have not used here before.");

  const now = Date.now();
  const items: BatchItem<"sqlite">[] = [
    db
      .update(schema.users)
      .set({
        passwordHash: await hashPassword(body.next, c.env.PASSWORD_PEPPER, iterations(c.env)),
        mustChangePassword: false,
        tempPasswordExpiresAt: null,
        passwordChangedAt: now,
        updatedAt: now,
      })
      .where(eq(schema.users.id, user.id)),
    // Other sessions end: a changed password should sign out anyone who had the old one.
    db.delete(schema.sessions).where(and(eq(schema.sessions.userId, user.id), ne(schema.sessions.id, session.id))),
    auditInsert(db, c, {
      actorId: user.id,
      action: "account.password_changed",
      target: { type: "person", id: user.id, label: user.name },
      details: forced ? "Replaced a temporary password" : "Changed their own password",
    }),
  ];
  let emailed = false;
  if (forced) {
    const device = await deviceItems(db, c, user);
    items.push(promoteSession(db, session.id, "active"), db.update(schema.users).set({ lastActiveAt: now }).where(eq(schema.users.id, user.id)), ...device.items);
    emailed = device.emailed;
  }
  await runBatch(db, items);
  if (forced) refreshSessionCookie(c, "active");
  if (emailed) kickDispatcher(c.env, c.executionCtx);
  return c.json({ ok: true });
});
