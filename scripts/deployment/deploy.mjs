// Deploys the Big Brain backend to its own Cloudflare account (decision 0019, docs/12-deployment/backend-account.md):
//   1. applies new D1 migrations to the live database,
//   2. deploys the API Worker,
//   3. deploys the cron Worker.
// The web app is not deployed here: Cloudflare Pages builds it from main on the other account.
// Needs the backend account's token in apps/api/.backend.vars, or CLOUDFLARE_API_TOKEN in the environment
// (GitHub Actions). Usage: `pnpm deploy:live`.
import { execFileSync } from "node:child_process";
import { basename, join } from "node:path";

const root = join(import.meta.dirname, "..", "..");
const api = join(root, "apps", "api");
const isWin = process.platform === "win32";

export function deploy() {
  execFileSync(isWin ? "npx.cmd" : "npx", ["tsx", "scripts/backend-setup.ts", "deploy"], { cwd: api, stdio: "inherit", shell: isWin });
  console.log("\nBackend deployed. The web app goes live when Cloudflare Pages finishes building main.");
}

// Run only when started directly (`node deploy.mjs`), not when auto-deploy.mjs imports it.
if (process.argv[1] && basename(process.argv[1]) === "deploy.mjs") {
  try {
    deploy();
  } catch (error) {
    console.error(`\nDeploy failed: ${error instanceof Error ? error.message : error}`);
    process.exit(1);
  }
}
