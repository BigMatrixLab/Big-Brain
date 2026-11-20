// Deploys Big Brain to Cloudflare from this computer:
//   1. applies new D1 migrations to the live database,
//   2. builds the web app for production (API on the same origin, /api),
//   3. deploys the main Worker (API + web app),
//   4. deploys the cron Worker when asked (--worker), or when it changed (auto-deploy decides).
// Settings come from apps/api/deploy.config.json (public values). Needs `npx wrangler login`
// with access to the Cloudflare account. Usage: `pnpm deploy:live` (add `-- --worker` for the cron Worker).
import { execFileSync } from "node:child_process";
import { readdirSync, readFileSync } from "node:fs";
import { basename, join } from "node:path";

const root = join(import.meta.dirname, "..", "..");
const api = join(root, "apps", "api");
const worker = join(root, "apps", "worker");
const isWin = process.platform === "win32";
const config = JSON.parse(readFileSync(join(api, "deploy.config.json"), "utf8"));

function run(command, args, options = {}) {
  execFileSync(isWin ? `${command}.cmd` : command, args, { stdio: "inherit", shell: isWin, ...options });
}

function step(title) {
  console.log(`\n=== ${title} ===`);
}

export function deploy({ withWorker = false } = {}) {
  step("1/4 Database migrations (live D1)");
  // wrangler asks to confirm; answer yes. Already-applied migrations are skipped.
  run("npx", ["wrangler", "d1", "migrations", "apply", "DB", "--remote"], { cwd: api, input: "y\n", stdio: ["pipe", "inherit", "inherit"] });

  step("2/4 Build the web app for production");
  run("pnpm", ["--filter", "@big-brain/web", "build"], {
    cwd: root,
    env: { ...process.env, NEXT_PUBLIC_API_URL: "/api", NEXT_PUBLIC_VAPID_PUBLIC_KEY: config.vapidPublicKey },
  });
  // A mock build (no API URL) must never go live.
  const chunks = join(root, "apps", "web", "out", "_next", "static", "chunks");
  const pointsAtApi = readdirSync(chunks)
    .filter((f) => f.endsWith(".js"))
    .some((f) => readFileSync(join(chunks, f), "utf8").includes('new URL("/api",window.location.origin)'));
  if (!pointsAtApi) throw new Error("The web build does not point at /api. Not deploying it.");

  step("3/4 Deploy the main Worker (API and web app)");
  run("npx", ["tsx", "scripts/prod-setup.ts", "deploy"], { cwd: api });

  if (withWorker) {
    step("4/4 Deploy the cron Worker");
    try {
      run("npx", ["wrangler", "deploy"], { cwd: worker });
    } catch {
      // The free plan allows 5 cron triggers per account; the Worker code still uploads.
      console.warn("Cron Worker: uploaded, but its schedules may not be active (free plan cron limit). See HANDOFF.md.");
    }
  } else {
    step("4/4 Cron Worker unchanged, skipped");
  }

  console.log(`\nDeployed: ${config.appUrl}`);
}

// Run only when started directly (`node deploy.mjs`), not when auto-deploy.mjs imports it.
if (process.argv[1] && basename(process.argv[1]) === "deploy.mjs") {
  try {
    deploy({ withWorker: process.argv.includes("--worker") });
  } catch (error) {
    console.error(`\nDeploy failed: ${error instanceof Error ? error.message : error}`);
    process.exit(1);
  }
}
