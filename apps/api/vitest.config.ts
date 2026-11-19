import { mkdirSync } from "node:fs";
import { cloudflareTest } from "@cloudflare/vitest-plugin";
import { defineConfig } from "vitest/config";
import { schemaStatements } from "./scripts/schema-sql";

// The Worker serves apps/web/out as static assets; tests only need the folder to exist.
mkdirSync("../web/out", { recursive: true });

export default defineConfig({
  plugins: [
    cloudflareTest(async () => ({
      wrangler: { configPath: "./wrangler.jsonc" },
      miniflare: {
        bindings: {
          TEST_SCHEMA: await schemaStatements(),
          ENVIRONMENT: "test",
          AUTH_SECRET: "test-auth-secret",
          PASSWORD_PEPPER: "test-pepper",
          TOTP_ENCRYPTION_KEY: "test-totp-key",
          PBKDF2_ITERATIONS: "1000",
        },
      },
    })),
  ],
  test: {
    setupFiles: ["./test/setup.ts"],
    // Workers-runtime tests run slower on a busy machine (dev servers open); the pre-push hook runs them.
    testTimeout: 15_000,
    hookTimeout: 30_000,
  },
});
