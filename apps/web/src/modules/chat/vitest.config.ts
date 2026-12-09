import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

// Runs the message box component tests in a DOM (happy-dom). The app-wide config has no DOM and skips .tsx tests. Use:
//   pnpm --filter @big-brain/web exec vitest run --config src/modules/chat/vitest.config.ts
export default defineConfig({
  root: fileURLToPath(new URL("../../..", import.meta.url)),
  resolve: { alias: { "@": fileURLToPath(new URL("../..", import.meta.url)) } },
  oxc: { jsx: { runtime: "automatic" } },
  test: { include: ["src/modules/chat/**/*.dom.test.tsx"], environment: "happy-dom" },
});
