import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

// Runs the editor tests in a DOM (happy-dom). The app-wide config has no DOM and skips these files. Use:
//   pnpm --filter @big-brain/web exec vitest run --config src/shared/rich-editor/vitest.config.ts
export default defineConfig({
  root: fileURLToPath(new URL("../../..", import.meta.url)),
  resolve: { alias: { "@": fileURLToPath(new URL("../..", import.meta.url)) } },
  oxc: { jsx: { runtime: "automatic" } },
  test: { include: ["src/shared/rich-editor/**/*.test.{ts,tsx}"], environment: "happy-dom" },
});
