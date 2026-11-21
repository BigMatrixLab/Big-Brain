import { execFileSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { generateVapidKeys } from "../src/lib/web-push";
import { seedSql } from "./seed-sql";

/*
 * Production helpers. Secrets are generated once into apps/api/.prod.vars (gitignored,
 * never printed) and kept there: the password pepper is needed again to re-seed.
 *
 *   tsx scripts/prod-setup.ts vars      create .prod.vars if missing
 *   tsx scripts/prod-setup.ts secrets   upload them as Worker secrets (big-brain, and CRON_SECRET to big-brain-cron)
 *   tsx scripts/prod-setup.ts seed      load the demo data into the remote D1 (wipes nothing; run once on an empty database)
 *   tsx scripts/prod-setup.ts deploy    deploy the main Worker (settings from deploy.config.json)
 *   tsx scripts/prod-setup.ts vapid     print the VAPID public key (safe to share; the web build needs it)
 *
 * deploy and vapid need only deploy.config.json (committed, public values), so teammates
 * can deploy without .prod.vars. If .prod.vars exists, its APP_URL, MAIL_FROM and
 * MAIL_ALLOWLIST override the shared file.
 */

const root = join(import.meta.dirname, "..");
const file = join(root, ".prod.vars");
const tmp = join(root, ".wrangler", "tmp-prod");

const SECRET_NAMES = ["AUTH_SECRET", "PASSWORD_PEPPER", "TOTP_ENCRYPTION_KEY", "CRON_SECRET", "VAPID_PUBLIC_KEY", "VAPID_PRIVATE_KEY", "VAPID_SUBJECT", "SEED_DEMO", "GOOGLE_OAUTH_CLIENT_ID", "GOOGLE_OAUTH_CLIENT_SECRET", "CALENDAR_TOKEN_KEY", "REALTIME_APP_TOKEN", "TURN_KEY_ID", "TURN_KEY_API_TOKEN"] as const;

function secret(): string {
  return randomBytes(32).toString("base64url");
}

function read(): Record<string, string> {
  const vars: Record<string, string> = {};
  for (const line of readFileSync(file, "utf8").split(/\r?\n/)) {
    const m = /^([A-Z0-9_]+)=(.*)$/.exec(line.trim());
    if (m) vars[m[1]!] = m[2]!;
  }
  return vars;
}

interface DeployConfig {
  appUrl: string;
  mailFrom?: string;
  mailAllowlist?: string;
  vapidPublicKey: string;
  cloudflareAccountId?: string;
  /** Google Calendar direct sync (docs/12-deployment/google-calendar.md). Needs its three secrets too. */
  googleCalendarEnabled?: boolean;
  /** Voice rooms (docs/12-deployment/voice.md). Needs realtimeAppId and the three voice secrets too. */
  voiceEnabled?: boolean;
  /** The Cloudflare Realtime SFU app id (public). */
  realtimeAppId?: string;
}

/** Public deploy settings: deploy.config.json, with .prod.vars values on top when that file exists. */
function deployConfig(): DeployConfig {
  const config = JSON.parse(readFileSync(join(root, "deploy.config.json"), "utf8")) as DeployConfig;
  if (!existsSync(file)) return config;
  const v = read();
  return {
    ...config,
    appUrl: v.APP_URL || config.appUrl,
    mailFrom: v.MAIL_FROM || config.mailFrom,
    mailAllowlist: v.MAIL_ALLOWLIST || config.mailAllowlist,
  };
}

function wrangler(args: string[], cwd = root): void {
  execFileSync(process.platform === "win32" ? "npx.cmd" : "npx", ["wrangler", ...args], { cwd, stdio: "inherit", shell: process.platform === "win32" });
}

async function vars(): Promise<void> {
  if (existsSync(file)) {
    console.log("apps/api/.prod.vars already exists; keeping it.");
    return;
  }
  const vapid = await generateVapidKeys();
  const lines = [
    "# Production secrets for big-brain. Never commit. Uploaded with `tsx scripts/prod-setup.ts secrets`.",
    `AUTH_SECRET=${secret()}`,
    `PASSWORD_PEPPER=${secret()}`,
    `TOTP_ENCRYPTION_KEY=${secret()}`,
    `CRON_SECRET=${secret()}`,
    `VAPID_PUBLIC_KEY=${vapid.publicKey}`,
    `VAPID_PRIVATE_KEY=${vapid.privateKey}`,
    "VAPID_SUBJECT=mailto:admin@big-matrix.com",
    "# Demo chat history in empty conversations. Remove (and `wrangler secret delete SEED_DEMO`) when real data starts.",
    "SEED_DEMO=1",
    "",
  ];
  writeFileSync(file, lines.join("\n"));
  console.log("Wrote apps/api/.prod.vars with new random secrets.");
}

function secrets(): void {
  const v = read();
  mkdirSync(tmp, { recursive: true });
  const api = join(tmp, "api-secrets.json");
  const cron = join(tmp, "cron-secrets.json");
  try {
    writeFileSync(api, JSON.stringify(Object.fromEntries(SECRET_NAMES.filter((n) => v[n]).map((n) => [n, v[n]]))));
    writeFileSync(cron, JSON.stringify({ CRON_SECRET: v.CRON_SECRET }));
    wrangler(["secret", "bulk", api]);
    wrangler(["secret", "bulk", cron], join(root, "..", "worker"));
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
}

async function seed(): Promise<void> {
  const v = read();
  mkdirSync(tmp, { recursive: true });
  const out = join(tmp, "seed.sql");
  try {
    const statements = await seedSql({ pepper: v.PASSWORD_PEPPER ?? "", totpKey: v.TOTP_ENCRYPTION_KEY ?? "", iterations: 20000 });
    writeFileSync(out, statements.join("\n"));
    wrangler(["d1", "execute", "DB", "--remote", "--yes", `--file=${out}`]);
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
}

/** Deploys the main Worker in production mode. APP_URL comes from .prod.vars (add `APP_URL=https://...`). Build apps/web first. */
function deploy(): void {
  const c = deployConfig();
  if (!c.appUrl) throw new Error("Set appUrl in apps/api/deploy.config.json first.");
  // MAIL_FROM: a plain address verified as a sender in Brevo (the name "Big Brain" is added).
  const from = c.mailFrom ? ["--var", `MAIL_FROM:${c.mailFrom}`] : [];
  // MAIL_ALLOWLIST: comma-separated addresses or @domains; only these get email (for previews with demo people).
  const allow = c.mailAllowlist ? ["--var", `MAIL_ALLOWLIST:${c.mailAllowlist}`] : [];
  // GOOGLE_CALENDAR_ENABLED: Connect Google Calendar stays off until the owner sets the flag and the secrets.
  const google = ["--var", `GOOGLE_CALENDAR_ENABLED:${c.googleCalendarEnabled === true ? "true" : "false"}`];
  // VOICE_ENABLED and REALTIME_APP_ID: voice rooms stay off until the owner sets both and the voice secrets.
  const voice = ["--var", `VOICE_ENABLED:${c.voiceEnabled === true ? "true" : "false"}`, ...(c.realtimeAppId ? ["--var", `REALTIME_APP_ID:${c.realtimeAppId}`] : [])];
  wrangler(["deploy", "--var", "ENVIRONMENT:production", "--var", `APP_URL:${c.appUrl}`, ...from, ...allow, ...google, ...voice]);
}

const command = process.argv[2];
const run: Record<string, () => unknown> = { vars, secrets, seed, deploy, vapid: () => console.log(deployConfig().vapidPublicKey) };
if (!command || !run[command]) {
  console.error("Usage: tsx scripts/prod-setup.ts vars|secrets|seed|deploy|vapid");
  process.exit(1);
}
Promise.resolve(run[command]!()).catch((error) => {
  console.error(error);
  process.exit(1);
});
