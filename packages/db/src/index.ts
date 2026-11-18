import { drizzle, type DrizzleD1Database } from "drizzle-orm/d1";
import * as schema from "./schema";

export { schema };
export type Schema = typeof schema;
export type Db = DrizzleD1Database<Schema>;

/** Drizzle over the D1 binding, with every table registered for relational queries. */
export function createDb(d1: D1Database): Db {
  return drizzle(d1, { schema });
}
