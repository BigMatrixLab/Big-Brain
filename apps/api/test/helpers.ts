import { env, SELF } from "cloudflare:test";
import { createDb, schema } from "@big-brain/db";
import { eq, getTableColumns } from "drizzle-orm";
import type { SeedBatch, SeedContext, ModuleSeed } from "../src/seed/types";
import { seedAccounts } from "../src/seed/accounts";
import { encryptString, randomToken, sha256Hex } from "../src/lib/crypto";
import { hashPassword } from "../src/lib/password";
import { newId } from "../src/lib/ids";
import { SESSION_COOKIE, SESSION_TTL_MS } from "../src/common/session";

/*
 * Test helpers for apps/api. Fixture people (packages/api-client/src/mock/fixtures.ts):
 *   usr_tanvir COO Superadmin, usr_monir CEO Superadmin, usr_farhan Admin (lead of Scriptor),
 *   usr_rafi Admin, usr_sadia Admin without 2FA, usr_misbah Member (Scriptor, Ledger),
 *   usr_nadia Member (Lab), usr_ayesha Member (Lab), usr_ruma invited, usr_jamal deactivated.
 */

export const db = () => createDb(env.DB);

const ctx = (): SeedContext => ({
  now: Date.now(),
  fixtureNow: Date.parse("2026-11-18T04:30:00Z"),
  hashPassword: (pw) => hashPassword(pw, env.PASSWORD_PEPPER, 1000),
  encrypt: (plain) => encryptString(env.TOTP_ENCRYPTION_KEY, plain),
  sha256: (v) => sha256Hex(v),
});

async function insertBatches(batches: SeedBatch[]): Promise<void> {
  const d = db();
  for (const { table, rows } of batches) {
    // D1 allows 100 bound parameters per query.
    const size = Math.max(1, Math.floor(100 / Object.keys(getTableColumns(table)).length));
    for (let i = 0; i < rows.length; i += size) {
      await d.insert(table).values(rows.slice(i, i + size) as never).onConflictDoNothing();
    }
  }
}

/** Inserts the demo accounts (entities, roles, people, 2FA). Safe to call more than once. */
export async function seedPeople(): Promise<void> {
  await insertBatches(await seedAccounts(ctx()));
}

/** Inserts a module's demo data, for example `await seedModule(projectsSeed)`. */
export async function seedModule(seed: ModuleSeed): Promise<void> {
  await insertBatches(await seed(ctx()));
}

/** A signed-in session cookie for a person, written straight to D1. */
export async function sessionFor(userId: string): Promise<string> {
  const token = randomToken();
  const now = Date.now();
  await db().insert(schema.sessions).values({
    id: newId("ses", now),
    userId,
    tokenHash: await sha256Hex(token),
    stage: "active",
    expiresAt: now + SESSION_TTL_MS,
    createdAt: now,
    lastActiveAt: now,
  });
  return `${SESSION_COOKIE}=${token}`;
}

export interface CallOptions {
  as?: string;
  body?: unknown;
  cookie?: string;
  headers?: Record<string, string>;
}

/** Calls the Worker: `await call("GET", "/api/v1/me", { as: "usr_misbah" })`. */
export async function call(method: string, path: string, options: CallOptions = {}): Promise<Response> {
  const headers: Record<string, string> = { accept: "application/json", ...options.headers };
  const cookie = options.cookie ?? (options.as ? await sessionFor(options.as) : undefined);
  if (cookie) headers.cookie = cookie;
  if (options.body !== undefined) headers["content-type"] = "application/json";
  return SELF.fetch(`https://brain.test${path}`, {
    method,
    headers,
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
  });
}

/** call() and parse JSON, asserting the status. */
export async function json<T = unknown>(method: string, path: string, options: CallOptions & { status?: number } = {}): Promise<T> {
  const res = await call(method, path, options);
  const body = await res.json().catch(() => null);
  const expected = options.status ?? 200;
  if (res.status !== expected) throw new Error(`${method} ${path} -> ${res.status}, expected ${expected}: ${JSON.stringify(body)}`);
  return body as T;
}

export async function userRow(id: string) {
  return db().select().from(schema.users).where(eq(schema.users.id, id)).get();
}
