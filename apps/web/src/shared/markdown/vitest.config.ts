import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

// Runs every test in this folder, including the .tsx render test the app-wide config skips
// (tsconfig keeps jsx for Next, so JSX has to be compiled here). Use:
//   pnpm --filter @big-brain/web exec vitest run --config src/shared/markdown/vitest.config.ts
export default defineConfig({
  root: fileURLToPath(new URL("../../..", import.meta.url)),
  resolve: { alias: { "@": fileURLToPath(new URL("../..", import.meta.url)) } },
  oxc: { jsx: { runtime: "automatic" } },
  test: { include: ["src/shared/markdown/**/*.test.{ts,tsx}"] },
});
