import { schema, type Db } from "@big-brain/db";
import { eq } from "drizzle-orm";
import type { BatchItem } from "drizzle-orm/batch";
import type { Context } from "hono";
import { getCookie, setCookie } from "hono/cookie";
import type { AppEnv, Env } from "../../env";
import { invalid, rateLimited } from "../../common/errors";
import { outboxEmail } from "../../common/notify";
import { clientIp } from "../../common/proxy";
import { SESSION_COOKIE, setSessionCookie, type SessionStage } from "../../common/session";
import { hmacSign, hmacVerify, sha256Hex } from "../../lib/crypto";
import { deviceFingerprintSource, parseUserAgent, sessionWords } from "../people/ua";

export const MAX_TRIES = 5;
export const LOCK_MS = 15 * 60_000;
export const RESEND_SECONDS = 30;
const IP_MAX_TRIES = 30;
const TRUST_COOKIE = "bb_device";
const TRUST_MS = 30 * 24 * 60 * 60 * 1000;

/** "ayesha@big-matrix.com" -> "ay***@big-matrix.com". */
export function maskEmail(email: string): string {
  const [name = "", domain = ""] = email.split("@");
  return `${name.slice(0, 2)}***@${domain}`;
}

/** An absolute app link such as `${APP_URL}/invite/?token=...`. */
export function appLink(env: Env, path: string, token: string): string {
  return `${env.APP_URL.replace(/\/+$/, "")}${path}?token=${encodeURIComponent(token)}`;
}

/** db.batch() needs a non-empty tuple; this takes a plain list. */
export async function runBatch(db: Db, items: BatchItem<"sqlite">[]): Promise<void> {
  const [first, ...rest] = items;
  if (first) await db.batch([first, ...rest]);
}

export function newSignInCode(): string {
  return String(crypto.getRandomValues(new Uint32Array(1))[0]! % 1_000_000).padStart(6, "0");
}

export function emailCodeHash(sessionId: string, code: string): Promise<string> {
  return sha256Hex(`${sessionId}:${code.trim()}`);
}

// ---------- Sign-in rate limiting (login_throttle) ----------

function lockedError(seconds = LOCK_MS / 1000): never {
  return rateLimited("Too many attempts. Try again in 15 minutes.", { retryAfterSeconds: seconds });
}

/** Throws rate_limited when any key is locked. */
export async function assertNotLocked(db: Db, keys: string[]): Promise<void> {
  for (const key of keys) {
    const row = await db.select().from(schema.loginThrottle).where(eq(schema.loginThrottle.key, key)).get();
    if (row?.lockedUntil && row.lockedUntil > Date.now()) lockedError(Math.ceil((row.lockedUntil - Date.now()) / 1000));
  }
}

/** Counts one failure. Returns attempts left, or null when this failure locked the key. */
export async function recordFailure(db: Db, key: string, max = MAX_TRIES): Promise<number | null> {
  const now = Date.now();
  const row = await db.select().from(schema.loginThrottle).where(eq(schema.loginThrottle.key, key)).get();
  const fresh = !row || (row.lockedUntil !== null && row.lockedUntil <= now) || now - row.windowStartedAt > LOCK_MS;
  const count = fresh ? 1 : row.failedCount + 1;
  const locked = count >= max;
  const values = {
    key,
    failedCount: locked ? 0 : count,
    windowStartedAt: fresh || locked ? now : row.windowStartedAt,
    lockedUntil: locked ? now + LOCK_MS : null,
  };
  await db.insert(schema.loginThrottle).values(values).onConflictDoUpdate({ target: schema.loginThrottle.key, set: values });
  return locked ? null : max - count;
}

export async function lockKey(db: Db, key: string): Promise<void> {
  const now = Date.now();
  const values = { key, failedCount: 0, windowStartedAt: now, lockedUntil: now + LOCK_MS };
  await db.insert(schema.loginThrottle).values(values).onConflictDoUpdate({ target: schema.loginThrottle.key, set: values });
}

export function clearFailures(db: Db, key: string) {
  return db.delete(schema.loginThrottle).where(eq(schema.loginThrottle.key, key));
}

export function signInKeys(c: Context<AppEnv>, email: string): { account: string; ip: string | null } {
  const ip = clientIp(c);
  return { account: `account:${email}`, ip: ip ? `ip:${ip}` : null };
}

/** A wrong password: counts against the account and the IP, then answers in the mock's shapes. */
export async function failSignIn(db: Db, keys: { account: string; ip: string | null }): Promise<never> {
  const left = await recordFailure(db, keys.account);
  const ipLeft = keys.ip ? await recordFailure(db, keys.ip, IP_MAX_TRIES) : 1;
  if (left === null || ipLeft === null) lockedError();
  return invalid("Email or password is wrong", { attemptsLeft: left });
}

// ---------- Trusted devices (30 days, signed cookie) ----------

function trustMessage(userId: string, exp: number, version: string): string {
  return `trust:${userId}:${exp}:${version}`;
}

/** Changes whenever 2FA or the password changes, which ends every trusted device. */
export function trustVersion(twoFactorUpdatedAt: number | null | undefined, passwordChangedAt: number | null | undefined): string {
  return `${twoFactorUpdatedAt ?? 0}:${passwordChangedAt ?? 0}`;
}

export async function isTrustedDevice(c: Context<AppEnv>, userId: string, version: string): Promise<boolean> {
  for (const entry of (getCookie(c, TRUST_COOKIE) ?? "").split("~")) {
    const [id, exp, sig] = entry.split(".");
    if (id !== userId || !exp || !sig || Number(exp) < Date.now()) continue;
    if (await hmacVerify(c.env.AUTH_SECRET, trustMessage(userId, Number(exp), version), sig)) return true;
  }
  return false;
}

export async function trustDevice(c: Context<AppEnv>, userId: string, version: string): Promise<void> {
  const exp = Date.now() + TRUST_MS;
  const sig = await hmacSign(c.env.AUTH_SECRET, trustMessage(userId, exp, version));
  const others = (getCookie(c, TRUST_COOKIE) ?? "")
    .split("~")
    .filter((e) => e && !e.startsWith(`${userId}.`))
    .slice(0, 4);
  setCookie(c, TRUST_COOKIE, [...others, `${userId}.${exp}.${sig}`].join("~"), {
    httpOnly: true,
    secure: true,
    sameSite: "Lax",
    path: "/",
    maxAge: Math.floor(TRUST_MS / 1000),
  });
}

// ---------- Known devices and the new-device email ----------

/**
 * Batch items that remember this browser and, when it is new for a person who
 * has signed in before, queue the "new device" email. `emailed` tells the caller to kick the Dispatcher.
 */
export async function deviceItems(
  db: Db,
  c: Context<AppEnv>,
  user: { id: string; email: string; name: string },
): Promise<{ items: BatchItem<"sqlite">[]; emailed: boolean }> {
  const ua = c.req.header("user-agent") ?? null;
  const fingerprint = await sha256Hex(deviceFingerprintSource(ua));
  const known = await db.select().from(schema.knownDevices).where(eq(schema.knownDevices.userId, user.id)).all();
  if (known.some((d) => d.fingerprint === fingerprint)) return { items: [], emailed: false };
  const now = Date.now();
  const items: BatchItem<"sqlite">[] = [db.insert(schema.knownDevices).values({ userId: user.id, fingerprint, firstSeenAt: now }).onConflictDoNothing()];
  const emailed = known.length > 0;
  if (emailed) {
    const words = sessionWords(parseUserAgent(ua));
    const city = (c.req.raw as { cf?: { city?: string } }).cf?.city;
    items.push(
      outboxEmail(
        db,
        user.email,
        "New sign-in to Big-Matrix Ops",
        `Hi ${user.name},\n\nYour account was just used to sign in from a new device: ${words}${city ? `, ${city}` : ""}.\n\nIf this was you, there is nothing to do. If it was not, change your password in Settings and ask a Superadmin to sign out your other sessions.\n`,
        now,
      ),
    );
  }
  return { items, emailed };
}

/** Re-sets the session cookie for the same token at a new stage (the pending cookie lives 10 minutes). */
export function refreshSessionCookie(c: Context<AppEnv>, stage: SessionStage): void {
  const token = getCookie(c, SESSION_COOKIE);
  if (token) setSessionCookie(c, token, stage);
}
