import { generateSQLiteDrizzleJson, generateSQLiteMigration } from "drizzle-kit/api";
import * as schema from "../../../packages/db/src/schema/index";

/**
 * The full schema as CREATE statements, generated from the Drizzle schema.
 * Used by tests and the local reset, so neither depends on migration history.
 */
export async function schemaStatements(): Promise<string[]> {
  const empty = await generateSQLiteDrizzleJson({});
  const current = await generateSQLiteDrizzleJson(schema as Record<string, unknown>);
  return generateSQLiteMigration(empty, current);
}
