import { schema, type Db } from "@big-brain/db";
import type { Level } from "@big-brain/types";
import { and, eq, ne } from "drizzle-orm";
import type { Context, MiddlewareHandler } from "hono";
import { deleteCookie, getCookie, setCookie } from "hono/cookie";
import type { AppEnv } from "../env";
import { newId } from "../lib/ids";
import { randomToken, sha256Hex } from "../lib/crypto";
import { assertLevel } from "./permissions";
import { clientIp } from "./proxy";
import { passwordChangeRequired, twoFactorRequired, unauthenticated } from "./errors";

export const SESSION_COOKIE = "bb_session";
/** Signed-in sessions last 30 days from the last request; pending sign-ins 10 minutes. */
export const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;
export const PENDING_TTL_MS = 10 * 60 * 1000;
/** last_active_at is written at most this often, to save D1 writes. */
const TOUCH_EVERY_MS = 5 * 60 * 1000;

export type SessionStage = "active" | "two_factor" | "change_password";

export interface SessionRecord {
  id: string;
  userId: string;
  stage: SessionStage;
  expiresAt: number;
  createdAt: number;
  lastActiveAt: number;
}

/** The signed-in person as every route sees them. */
export interface Viewer {
  id: string;
  name: string;
  email: string;
  level: Level;
  roleId: string;
  status: "invited" | "active" | "deactivated";
  twoFactorEnabled: boolean;
  mustChangePassword: boolean;
  logbookExempt: boolean;
  /** A Superadmin gave this person the Fund tracker (Superadmins always have it; see fund-tracker/access.ts). */
  fundTrackerAccess: boolean;
  /** A Superadmin's choice about the Git Organizer; null is the level's default (see git-organizer/access.ts). */
  gitOrganizerAccess: boolean | null;
}

/**
 * Loads the session cookie (any stage) and its person into c.var.session and
 * c.var.viewer. Never throws: routes decide what they require.
 */
export const sessionMiddleware: MiddlewareHandler<AppEnv> = async (c, next) => {
  c.set("session", null);
  c.set("viewer", null);
  const token = getCookie(c, SESSION_COOKIE);
  if (token) {
    const db = c.var.db;
    const tokenHash = await sha256Hex(token);
    const row = await db
      .select({ s: schema.sessions, u: schema.users, exempt: schema.roles.logbookExempt })
      .from(schema.sessions)
      .innerJoin(schema.users, eq(schema.users.id, schema.sessions.userId))
      .innerJoin(schema.roles, eq(schema.roles.id, schema.users.roleId))
      .where(eq(schema.sessions.tokenHash, tokenHash))
      .get();
    const now = Date.now();
    if (row && row.s.expiresAt > now && row.u.status === "active") {
      c.set("session", {
        id: row.s.id,
        userId: row.s.userId,
        stage: row.s.stage,
        expiresAt: row.s.expiresAt,
        createdAt: row.s.createdAt,
        lastActiveAt: row.s.lastActiveAt,
      });
      c.set("viewer", {
        id: row.u.id,
        name: row.u.name,
        email: row.u.email,
        level: row.u.permissionLevel,
        roleId: row.u.roleId,
        status: row.u.status,
        twoFactorEnabled: row.u.twoFactorEnabled,
        mustChangePassword: row.u.mustChangePassword,
        logbookExempt: row.exempt,
        fundTrackerAccess: row.u.fundTrackerAccess,
        gitOrganizerAccess: row.u.gitOrganizerAccess,
      });
      if (row.s.stage === "active" && now - row.s.lastActiveAt > TOUCH_EVERY_MS) {
        c.executionCtx.waitUntil(
          db.batch([
            db.update(schema.sessions).set({ lastActiveAt: now, expiresAt: now + SESSION_TTL_MS }).where(eq(schema.sessions.id, row.s.id)),
            db.update(schema.users).set({ lastActiveAt: now }).where(eq(schema.users.id, row.u.id)),
          ]),
        );
      }
    }
  }
  await next();
};

export interface RequireOptions {
  /** Let Admins and Superadmins without 2FA through (Settings, 2FA setup, sign-out, /me). */
  allowMissingTwoFactor?: boolean;
}

/**
 * The signed-in person for a normal route: a completed sign-in on an active
 * account. Admins and Superadmins without 2FA get two_factor_required.
 */
export function requireViewer(c: Context<AppEnv>, options: RequireOptions = {}): Viewer {
  const session = c.var.session;
  const viewer = c.var.viewer;
  if (!session || !viewer) unauthenticated();
  if (session.stage === "change_password") passwordChangeRequired();
  if (session.stage !== "active") unauthenticated();
  if (!options.allowMissingTwoFactor && viewer.level !== "member" && !viewer.twoFactorEnabled) twoFactorRequired();
  return viewer;
}

/** requireViewer plus a minimum permission level. */
export function requireLevel(c: Context<AppEnv>, min: Level, message?: string): Viewer {
  const viewer = requireViewer(c);
  assertLevel(viewer, min, message);
  return viewer;
}

/** A pending sign-in at the given stage (second step, or temporary password change). */
export function requirePending(c: Context<AppEnv>, stage: Exclude<SessionStage, "active">): { session: SessionRecord; viewer: Viewer } {
  const session = c.var.session;
  const viewer = c.var.viewer;
  if (!session || !viewer || session.stage !== stage) unauthenticated("Your sign-in expired. Sign in again.");
  return { session, viewer };
}

function sessionInsert(db: Db, values: typeof schema.sessions.$inferInsert) {
  return db.insert(schema.sessions).values(values);
}

/**
 * A new session row (not yet written: add `insert` to your batch) and its cookie token.
 * Pending stages expire after 10 minutes.
 */
export async function newSession(
  db: Db,
  c: Context<AppEnv>,
  userId: string,
  stage: SessionStage,
): Promise<{ token: string; id: string; insert: ReturnType<typeof sessionInsert> }> {
  const token = randomToken();
  const now = Date.now();
  const id = newId("ses", now);
  const insert = sessionInsert(db, {
    id,
    userId,
    tokenHash: await sha256Hex(token),
    stage,
    expiresAt: now + (stage === "active" ? SESSION_TTL_MS : PENDING_TTL_MS),
    ipAddress: clientIp(c),
    userAgent: c.req.header("user-agent") ?? null,
    city: (c.req.raw as { cf?: { city?: string } }).cf?.city ?? null,
    createdAt: now,
    lastActiveAt: now,
  });
  return { token, id, insert };
}

/** Moves a pending session to another stage (for example two_factor -> active). */
export function promoteSession(db: Db, sessionId: string, stage: SessionStage) {
  const now = Date.now();
  return db
    .update(schema.sessions)
    .set({ stage, lastActiveAt: now, expiresAt: now + (stage === "active" ? SESSION_TTL_MS : PENDING_TTL_MS) })
    .where(eq(schema.sessions.id, sessionId));
}

/** Ends every session of a person (deactivation, password reset, force logout). */
export function endAllSessions(db: Db, userId: string, exceptSessionId?: string) {
  return exceptSessionId
    ? db.delete(schema.sessions).where(and(eq(schema.sessions.userId, userId), ne(schema.sessions.id, exceptSessionId)))
    : db.delete(schema.sessions).where(eq(schema.sessions.userId, userId));
}

export function setSessionCookie(c: Context<AppEnv>, token: string, stage: SessionStage): void {
  setCookie(c, SESSION_COOKIE, token, {
    httpOnly: true,
    secure: true,
    sameSite: "Lax",
    path: "/",
    maxAge: Math.floor((stage === "active" ? SESSION_TTL_MS : PENDING_TTL_MS) / 1000),
  });
}

export function clearSessionCookie(c: Context<AppEnv>): void {
  deleteCookie(c, SESSION_COOKIE, { path: "/", secure: true });
}
