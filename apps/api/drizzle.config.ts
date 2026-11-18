import { defineConfig } from "drizzle-kit";

// `pnpm --filter @big-brain/api db:generate` writes a new migration to /database/migrations.
export default defineConfig({
  dialect: "sqlite",
  schema: "../../packages/db/src/schema/index.ts",
  out: "../../database/migrations",
});
