// Called by .githooks/pre-push after the checks pass. Deploys only when this push is
// going to main, exactly what is being pushed is checked out with no local changes,
// the push will be accepted (fast-forward), and this computer can reach the Cloudflare
// account. Otherwise it explains why and lets the push continue without deploying.
// Exit code 1 (a failed deploy) stops the push, so main and the live site stay in step.
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { deploy } from "./deploy.mjs";

const root = join(import.meta.dirname, "..", "..");
const ZERO = /^0+$/;

function git(args) {
  return execFileSync("git", args, { cwd: root, encoding: "utf8" }).trim();
}

function skip(reason) {
  console.log(`Auto-deploy skipped: ${reason}`);
  process.exit(0);
}

// pre-push gives one line per ref: <local ref> <local sha> <remote ref> <remote sha>
const lines = readFileSync(0, "utf8").split(/\r?\n/).filter(Boolean);
// Push to main without going live (the checks still run): BB_SKIP_DEPLOY=1 git push
if (process.env.BB_SKIP_DEPLOY === "1") skip("BB_SKIP_DEPLOY=1 is set, so main is pushed without deploying.");
const main = lines.map((l) => l.split(" ")).find(([, , remoteRef]) => remoteRef === "refs/heads/main");
if (!main) skip("this push does not update main.");
// GitHub Actions deploys every push to main (.github/workflows/deploy.yml), from any computer.
// Deploy from this computer instead with BB_LOCAL_DEPLOY=1 git push, or `pnpm deploy:live`.
if (process.env.BB_LOCAL_DEPLOY !== "1") skip("GitHub Actions deploys main after the push (workflow Deploy).");
const [, localSha, , remoteSha] = main;
if (ZERO.test(localSha)) skip("this push deletes main.");

if (git(["rev-parse", "HEAD"]) !== localSha) skip("the commit being pushed is not the one checked out here. Check out main and push from it to deploy.");
if (git(["status", "--porcelain"]) !== "") skip("you have uncommitted changes, and they would go live. Commit or stash them, then push again.");
if (!ZERO.test(remoteSha)) {
  try {
    git(["merge-base", "--is-ancestor", remoteSha, localSha]);
  } catch {
    skip("GitHub has commits you do not have, so this push will be rejected. Run `git pull`, then push again.");
  }
}

// The backend account's token lives in apps/api/.backend.vars (docs/12-deployment/backend-account.md).
const vars = join(root, "apps", "api", ".backend.vars");
if (!existsSync(vars) || !/^CLOUDFLARE_API_TOKEN=.+$/m.test(readFileSync(vars, "utf8"))) {
  skip("this computer has no token for the backend Cloudflare account (apps/api/.backend.vars).");
}

console.log("\nAuto-deploy: pushing to main, deploying the backend first...");
try {
  deploy();
} catch (error) {
  console.error(`\nAuto-deploy failed: ${error instanceof Error ? error.message : error}`);
  console.error("Push stopped so main and the live site stay in step. Fix it and push again, or deploy by hand with `pnpm deploy:live`.");
  process.exit(1);
}
