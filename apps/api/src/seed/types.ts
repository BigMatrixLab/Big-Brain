import type { SQLiteTable } from "drizzle-orm/sqlite-core";

/**
 * Demo data for local development and previews. Each module returns rows for its
 * own Drizzle tables, using the same ids and records as the api-client mock fixtures
 * (packages/api-client/src/mock and src/modules), so the app looks the same on the real API.
 * Values use Drizzle's JS types ($inferInsert): Unix ms numbers, booleans, objects for JSON columns.
 */
export interface SeedBatch<T extends SQLiteTable = SQLiteTable> {
  table: T;
  rows: T["$inferInsert"][];
}

export interface SeedContext {
  /** Real clock at seed time (Unix ms). */
  now: number;
  /** The mock fixtures' "now": Wed 18 Nov 2026, 10:30 Dhaka (FIXTURE_NOW). */
  fixtureNow: number;
  hashPassword(password: string): Promise<string>;
  /** AES-GCM with TOTP_ENCRYPTION_KEY, as lib/crypto encryptString. */
  encrypt(plaintext: string): Promise<string>;
  sha256(value: string): Promise<string>;
}

export type ModuleSeed = (ctx: SeedContext) => Promise<SeedBatch[]>;

/** Typed helper: seedRows(schema.projects, [...]). */
export function seedRows<T extends SQLiteTable>(table: T, rows: T["$inferInsert"][]): SeedBatch {
  return { table, rows } as unknown as SeedBatch;
}
