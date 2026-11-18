import { env } from "cloudflare:test";
import { beforeAll } from "vitest";

// Creates the full schema (generated from packages/db in vitest.config.ts) once per test file.
beforeAll(async () => {
  const statements = (env.TEST_SCHEMA ?? []).map((s) =>
    s
      .replace(/CREATE TABLE `/g, "CREATE TABLE IF NOT EXISTS `")
      .replace(/CREATE UNIQUE INDEX `/g, "CREATE UNIQUE INDEX IF NOT EXISTS `")
      .replace(/CREATE INDEX `/g, "CREATE INDEX IF NOT EXISTS `"),
  );
  await env.DB.batch(statements.map((s) => env.DB.prepare(s)));
});
