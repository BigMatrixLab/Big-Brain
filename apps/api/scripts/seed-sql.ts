import { drizzle } from "drizzle-orm/d1";
import { getTableName } from "drizzle-orm";
import { FIXTURE_NOW } from "@big-brain/api-client/mock/fixtures";
import { seeds } from "../src/seed/index";
import { liveSeeds } from "../src/seed/live/index";
import type { ModuleSeed, SeedContext } from "../src/seed/types";
import { encryptString, sha256Hex } from "../src/lib/crypto";
import { hashPassword } from "../src/lib/password";

type Secrets = { pepper: string; totpKey: string; iterations: number };

function contextFor(secrets: Secrets): SeedContext {
  return {
    now: Date.now(),
    fixtureNow: Date.parse(FIXTURE_NOW),
    hashPassword: (pw) => hashPassword(pw, secrets.pepper, secrets.iterations),
    encrypt: (plain) => encryptString(secrets.totpKey, plain),
    sha256: (v) => sha256Hex(v),
  };
}

/** Renders each module's rows as multi-row INSERTs (values inlined). `replace` turns them into insert-or-replace. */
export async function render(list: [string, ModuleSeed][], ctx: SeedContext, replace: boolean): Promise<string[]> {
  // Only used to render SQL; never executed.
  const db = drizzle({} as D1Database);
  const out: string[] = [];
  for (const [name, seed] of list) {
    const batches = await seed(ctx);
    for (const { table, rows } of batches) {
      if (rows.length === 0) continue;
      out.push(`-- ${name}: ${getTableName(table)} (${rows.length})`);
      for (let i = 0; i < rows.length; i += 20) {
        const { sql, params } = db.insert(table).values(rows.slice(i, i + 20) as never).toSQL();
        const statement = replace ? sql.replace(/^insert into/i, "insert or replace into") : sql;
        out.push(`${inline(statement, params)};`);
      }
    }
  }
  return out;
}

/** After live cards are added, each project's next card number moves past them (never backwards). */
const NEXT_CARD_NUMBER =
  'update "projects" set "next_card_number" = max("next_card_number", (select coalesce(max("number"), 0) + 1 from "cards" where "cards"."project_id" = "projects"."id"));';

/** Builds the demo data as plain SQL statements (values inlined), in seed order. */
export async function seedSql(secrets: Secrets, options: { live?: boolean } = {}): Promise<string[]> {
  const ctx = contextFor(secrets);
  const out = await render(seeds, ctx, false);
  if (options.live) out.push(...(await liveSeedSql(secrets)));
  return out;
}

/**
 * Only the live demo data (dated from today), as insert-or-replace statements, for adding to a database that is
 * already set up. Loading it twice replaces the same rows.
 */
export async function liveSeedSql(secrets: Secrets = { pepper: "", totpKey: "", iterations: 1 }): Promise<string[]> {
  const out = await render(liveSeeds, contextFor(secrets), true);
  out.push("-- live: next card numbers", NEXT_CARD_NUMBER);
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
