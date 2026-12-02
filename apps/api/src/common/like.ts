import { or, sql, type SQL } from "drizzle-orm";

/*
 * Case-insensitive "contains" with instr() rather than LIKE: D1 refuses a LIKE pattern over 50 bytes and a search
 * may be 80 characters. instr needs no escaping, so %, _ and \ in the text are plain characters. SQLite lower() folds
 * ASCII only, the same as LIKE.
 */

/** True when any of the columns contains `q`, ignoring case (null columns never match). */
export function likeAny(q: string, ...columns: unknown[]): SQL {
  const needle = q.toLowerCase();
  return or(...columns.map((col) => sql`instr(lower(${col}), ${needle}) > 0`)) as SQL;
}
