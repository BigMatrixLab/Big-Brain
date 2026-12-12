// Runs the whole app locally: the API Worker (wrangler dev, :8787) and the web
// app (next dev, :3000) pointed at it. First run creates the local database
// with demo data. Usage: `pnpm dev` from the repo root. Ctrl+C stops both.
import { spawn, spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

const root = join(import.meta.dirname, "..", "..");
const api = join(root, "apps", "api");
const web = join(root, "apps", "web");
const isWin = process.platform === "win32";
const pnpm = isWin ? "pnpm.cmd" : "pnpm";

const devVars = join(api, ".dev.vars");
const hasDb = existsSync(join(api, ".wrangler", "state", "v3", "d1"));
if (!existsSync(devVars) || !hasDb || process.argv.includes("--reset")) {
  console.log("Setting up the local database with demo data...");
  const r = spawnSync(pnpm, ["--filter", "@big-brain/api", "setup:local"], { cwd: root, stdio: "inherit", shell: isWin });
  if (r.status !== 0) process.exit(r.status ?? 1);
}

const vars = Object.fromEntries(
  readFileSync(devVars, "utf8")
    .split(/\r?\n/)
    .map((l) => /^([A-Z0-9_]+)=(.*)$/.exec(l.trim()))
    .filter(Boolean)
    .map((m) => [m[1], m[2]]),
);

// Windows sometimes reserves a port range that holds 8787 (Hyper-V, WSL; see `netsh interface ipv4 show
// excludedportrange protocol=tcp`), and wrangler then says "Address already in use". BB_API_PORT=8899 pnpm dev
// runs the API on another port; its own links (APP_URL) follow.
const apiPort = process.env.BB_API_PORT ?? "8787";
const apiArgs = ["exec", "wrangler", "dev", "--port", apiPort, ...(apiPort === "8787" ? [] : ["--var", `APP_URL:http://localhost:${apiPort}`])];

const children = [
  spawn(pnpm, apiArgs, { cwd: api, stdio: "inherit", shell: isWin }),
  spawn(pnpm, ["dev"], {
    cwd: web,
    stdio: "inherit",
    shell: isWin,
    env: {
      ...process.env,
      NEXT_PUBLIC_API_URL: `http://localhost:${apiPort}/api`,
      NEXT_PUBLIC_VAPID_PUBLIC_KEY: vars.VAPID_PUBLIC_KEY ?? "",
    },
  }),
];

const stop = () => {
  for (const child of children) if (!child.killed) child.kill();
  process.exit(0);
};
process.on("SIGINT", stop);
process.on("SIGTERM", stop);
for (const child of children) child.on("exit", (code) => code && code !== 0 && stop());
