import { drizzle } from "drizzle-orm/d1";
import { getTableName } from "drizzle-orm";
import { FIXTURE_NOW } from "@big-brain/api-client/mock/fixtures";
import { seeds } from "../src/seed/index";
import type { SeedContext } from "../src/seed/types";
import { encryptString, sha256Hex } from "../src/lib/crypto";
import { hashPassword } from "../src/lib/password";

/** Builds the demo data as plain SQL statements (values inlined), in seed order. */
export async function seedSql(secrets: { pepper: string; totpKey: string; iterations: number }): Promise<string[]> {
  const ctx: SeedContext = {
    now: Date.now(),
    fixtureNow: Date.parse(FIXTURE_NOW),
    hashPassword: (pw) => hashPassword(pw, secrets.pepper, secrets.iterations),
    encrypt: (plain) => encryptString(secrets.totpKey, plain),
    sha256: (v) => sha256Hex(v),
  };
  // Only used to render SQL; never executed.
  const db = drizzle({} as D1Database);
  const out: string[] = [];
  for (const [name, seed] of seeds) {
    const batches = await seed(ctx);
    for (const { table, rows } of batches) {
      if (rows.length === 0) continue;
      out.push(`-- ${name}: ${getTableName(table)} (${rows.length})`);
      for (let i = 0; i < rows.length; i += 20) {
        const { sql, params } = db.insert(table).values(rows.slice(i, i + 20) as never).toSQL();
        out.push(`${inline(sql, params)};`);
      }
    }
  }
  return out;
}

function literal(value: unknown): string {
  if (value === null || value === undefined) return "NULL";
  if (typeof value === "number") return Number.isFinite(value) ? String(value) : "NULL";
  if (typeof value === "bigint") return value.toString();
  if (typeof value === "boolean") return value ? "1" : "0";
  if (value instanceof Date) return String(value.getTime());
  const text = typeof value === "string" ? value : JSON.stringify(value);
  return `'${text.replace(/'/g, "''")}'`;
}

function inline(sql: string, params: unknown[]): string {
  let i = 0;
  return sql.replace(/\?/g, () => literal(params[i++]));
}
