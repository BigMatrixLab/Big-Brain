import { execFileSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { schema } from "@big-brain/db";
import { LEAVE_TYPE_FIXTURES } from "@big-brain/api-client/modules/leave-fixtures";
import { entities as fixtureEntities, roles as fixtureRoles } from "@big-brain/api-client/mock/fixtures";
import { generateVapidKeys } from "../src/lib/web-push";
import { encryptString, randomToken, sha256Hex } from "../src/lib/crypto";
import { hashPassword } from "../src/lib/password";
import { newId } from "../src/lib/ids";
import { seedRows, type ModuleSeed, type SeedContext } from "../src/seed/types";
import { render } from "./seed-sql";

/*
 * The API on its own Cloudflare account (decision 0019). The web app lives on another account and reaches
 * this Worker through its proxy. Settings: wrangler.backend.jsonc (API) and ../worker/wrangler.backend.jsonc
 * (cron). Secrets and the deploy token live in apps/api/.backend.vars (gitignored, never printed).
 *
 *   tsx scripts/backend-setup.ts vars              create .backend.vars with new random secrets (keeps an existing file)
 *   tsx scripts/backend-setup.ts secrets           upload the Worker secrets (API, and CRON_SECRET to the cron Worker)
 *   tsx scripts/backend-setup.ts deploy            apply D1 migrations, deploy the API Worker and the cron Worker
 *   tsx scripts/backend-setup.ts bootstrap <email> fresh database only: base data and one Superadmin invite
 *   tsx scripts/backend-setup.ts invite <email>    a new Superadmin invite link for that account (the old one stops working)
 *   tsx scripts/backend-setup.ts wrangler <args>   run wrangler against the backend account, such as `d1 list`
 *
 * The invite link is written to apps/api/.backend-invite.txt and emailed once mail is set up.
 */

const root = join(import.meta.dirname, "..");
const file = join(root, ".backend.vars");
const inviteFile = join(root, ".backend-invite.txt");
const tmp = join(root, ".wrangler", "tmp-backend");
const API_CONFIG = "wrangler.backend.jsonc";
const isWin = process.platform === "win32";

const WORKER_SECRETS = ["AUTH_SECRET", "PASSWORD_PEPPER", "TOTP_ENCRYPTION_KEY", "CRON_SECRET", "VAPID_PUBLIC_KEY", "VAPID_PRIVATE_KEY", "VAPID_SUBJECT", "PROXY_SECRET", "MAILTRAP_API_KEY"] as const;
const SUPERADMIN_ID = "usr_superadmin";
const SUPERADMIN_ROLE = fixtureRoles.ceo.id;
const INVITE_TTL_MS = 30 * 24 * 60 * 60 * 1000;

function read(): Record<string, string> {
  if (!existsSync(file)) throw new Error("apps/api/.backend.vars is missing. Run `tsx scripts/backend-setup.ts vars` first.");
  const vars: Record<string, string> = {};
  for (const line of readFileSync(file, "utf8").split(/\r?\n/)) {
    const m = /^([A-Z0-9_]+)=(.*)$/.exec(line.trim());
    if (m && m[2]) vars[m[1]!] = m[2]!;
  }
  return vars;
}

function accountId(): string {
  const config = readFileSync(join(root, API_CONFIG), "utf8");
  const id = /"account_id":\s*"([0-9a-f]{32})"/.exec(config)?.[1];
  if (!id) throw new Error(`No account_id in apps/api/${API_CONFIG}.`);
  return id;
}

/**
 * Runs wrangler with the backend account's token, never the computer's own wrangler login. The token comes
 * from .backend.vars on a computer, or from the CLOUDFLARE_API_TOKEN environment variable in GitHub Actions.
 */
function wrangler(args: string[], cwd = root, options: { input?: string } = {}): void {
  const token = (existsSync(file) ? read().CLOUDFLARE_API_TOKEN : undefined) ?? process.env.CLOUDFLARE_API_TOKEN;
  if (!token) throw new Error("Put the backend account's API token in apps/api/.backend.vars (CLOUDFLARE_API_TOKEN=...).");
  execFileSync(isWin ? "npx.cmd" : "npx", ["wrangler", ...args], {
    cwd,
    shell: isWin,
    input: options.input,
    stdio: [options.input === undefined ? "inherit" : "pipe", "inherit", "inherit"],
    env: { ...process.env, CLOUDFLARE_API_TOKEN: token, CLOUDFLARE_ACCOUNT_ID: accountId() },
  });
}

async function vars(): Promise<void> {
  if (existsSync(file)) {
    console.log("apps/api/.backend.vars already exists; keeping it.");
    return;
  }
  const secret = () => randomBytes(32).toString("base64url");
  const vapid = await generateVapidKeys();
  const lines = [
    "# Backend account secrets (decision 0019). Never commit. Uploaded with `tsx scripts/backend-setup.ts secrets`.",
    "# Fill in the two blank values yourself.",
    "",
    "# Cloudflare API token for the backend account: Workers Scripts Edit, D1 Edit, R2 Edit, Account Settings Read.",
    "CLOUDFLARE_API_TOKEN=",
    "# Mailtrap sending API token (Sending Domains > big-matrix.com > Integration > API).",
    "MAILTRAP_API_KEY=",
    "",
    `AUTH_SECRET=${secret()}`,
    `PASSWORD_PEPPER=${secret()}`,
    `TOTP_ENCRYPTION_KEY=${secret()}`,
    `CRON_SECRET=${secret()}`,
    "# Shared with the web app's proxy Worker on the frontend account.",
    `PROXY_SECRET=${secret()}`,
    "# VAPID_PUBLIC_KEY is public: the web build needs it (NEXT_PUBLIC_VAPID_PUBLIC_KEY).",
    `VAPID_PUBLIC_KEY=${vapid.publicKey}`,
    `VAPID_PRIVATE_KEY=${vapid.privateKey}`,
    "VAPID_SUBJECT=mailto:hr@big-matrix.com",
    "",
  ];
  writeFileSync(file, lines.join("\n"));
  console.log("Wrote apps/api/.backend.vars with new random secrets. Fill in CLOUDFLARE_API_TOKEN and MAILTRAP_API_KEY.");
}

function secrets(): void {
  const v = read();
  mkdirSync(tmp, { recursive: true });
  const api = join(tmp, "api-secrets.json");
  const cron = join(tmp, "cron-secrets.json");
  try {
    const missing = WORKER_SECRETS.filter((n) => !v[n]);
    if (missing.length) console.warn(`Not set yet, skipped: ${missing.join(", ")}`);
    writeFileSync(api, JSON.stringify(Object.fromEntries(WORKER_SECRETS.filter((n) => v[n]).map((n) => [n, v[n]]))));
    writeFileSync(cron, JSON.stringify({ CRON_SECRET: v.CRON_SECRET }));
    wrangler(["secret", "bulk", api, "--config", API_CONFIG]);
    wrangler(["secret", "bulk", cron, "--config", "wrangler.backend.jsonc"], join(root, "..", "worker"));
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
}

function deploy(): void {
  console.log("\n=== 1/3 D1 migrations ===");
  wrangler(["d1", "migrations", "apply", "DB", "--remote", "--config", API_CONFIG], root, { input: "y\n" });
  console.log("\n=== 2/3 API Worker ===");
  wrangler(["deploy", "--config", API_CONFIG]);
  console.log("\n=== 3/3 Cron Worker ===");
  wrangler(["deploy", "--config", "wrangler.backend.jsonc"], join(root, "..", "worker"));
}

function appUrl(): string {
  const url = /"APP_URL":\s*"([^"]+)"/.exec(readFileSync(join(root, API_CONFIG), "utf8"))?.[1];
  if (!url) throw new Error(`No APP_URL in apps/api/${API_CONFIG}.`);
  return url.replace(/\/+$/, "");
}

function inviteEmail(link: string): { subject: string; text: string } {
  return {
    subject: "You're invited to Big-Matrix Ops",
    text: `Hi,\n\nYou have been invited to Big-Matrix Ops as its first Superadmin. Open this link to choose a password and set up your profile. It works once and expires in 30 days:\n\n${link}\n\nIf you were not expecting this, ignore this email.\n`,
  };
}

/** Base data only: the two entities and the roles. No people, projects or demo content. */
const baseData: ModuleSeed = async (ctx) => [
  seedRows(
    schema.entities,
    fixtureEntities.map((e) => ({ id: e.id, name: e.name, legalName: e.legalName, referencePrefix: e.id === "solutions" ? "BMS" : "BML", letterheadSettings: null })),
  ),
  seedRows(
    schema.roles,
    Object.values(fixtureRoles).map((r, i) => ({
      id: r.id,
      name: r.name,
      colorHex: r.color,
      defaultPermissionLevel: r.defaultLevel,
      isSuperadminRole: r.defaultLevel === "superadmin",
      logbookExempt: r.id === "role_ceo",
      sortOrder: i,
      createdAt: ctx.now,
      updatedAt: ctx.now,
      createdBy: null,
    })),
  ),
];

/** The Superadmin (invited, no password yet) and the rows that need a person: leave types. Document types come from migrations. */
function superadmin(email: string, tokenHash: string, link: string): ModuleSeed {
  return async (ctx) => {
    const mail = inviteEmail(link);
    return [
      seedRows(schema.users, [
        {
          id: SUPERADMIN_ID,
          email,
          name: "superadmin",
          roleId: SUPERADMIN_ROLE,
          permissionLevel: "superadmin",
          status: "invited",
          joinedAt: ctx.now,
          invitedAt: ctx.now,
          createdAt: ctx.now,
          updatedAt: ctx.now,
          createdBy: null,
        },
      ]),
      seedRows(
        schema.userEntities,
        fixtureEntities.map((e) => ({ userId: SUPERADMIN_ID, entityId: e.id, addedBy: SUPERADMIN_ID, addedAt: ctx.now })),
      ),
      seedRows(schema.invites, [inviteRow(email, tokenHash, ctx.now)]),
      seedRows(schema.outbox, [{ id: newId("out", ctx.now), channel: "email", recipient: email, payload: mail, status: "pending", nextAttemptAt: ctx.now, createdAt: ctx.now }]),
      seedRows(
        schema.leaveTypes,
        LEAVE_TYPE_FIXTURES.map((t) => ({ ...t, retiredAt: null, createdAt: ctx.now, updatedAt: ctx.now, createdBy: SUPERADMIN_ID })),
      ),
    ];
  };
}

function inviteRow(email: string, tokenHash: string, now: number): typeof schema.invites.$inferInsert {
  return {
    id: newId("inv", now),
    userId: SUPERADMIN_ID,
    email,
    name: "superadmin",
    roleId: SUPERADMIN_ROLE,
    permissionLevel: "superadmin",
    entityIds: fixtureEntities.map((e) => e.id),
    tokenHash,
    expiresAt: now + INVITE_TTL_MS,
    invitedBy: SUPERADMIN_ID,
    createdAt: now,
  };
}

function emailArg(): string {
  const email = (process.argv[3] ?? "").trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error("Give the Superadmin's email: tsx scripts/backend-setup.ts bootstrap name@example.com");
  return email;
}

function context(v: Record<string, string>): SeedContext {
  return {
    now: Date.now(),
    fixtureNow: Date.now(),
    hashPassword: (pw) => hashPassword(pw, v.PASSWORD_PEPPER ?? "", 20000),
    encrypt: (plain) => encryptString(v.TOTP_ENCRYPTION_KEY ?? "", plain),
    sha256: (value) => sha256Hex(value),
  };
}

function execute(statements: string[]): void {
  mkdirSync(tmp, { recursive: true });
  const out = join(tmp, "bootstrap.sql");
  try {
    writeFileSync(out, statements.join("\n"));
    wrangler(["d1", "execute", "DB", "--remote", "--yes", `--file=${out}`, "--config", API_CONFIG]);
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
}

function saveLink(email: string, link: string): void {
  writeFileSync(inviteFile, `Superadmin invite for ${email} (works once, expires in 30 days):\n${link}\n`);
  console.log(`Invite link saved to apps/api/.backend-invite.txt (not printed). It is also queued as an email to ${email}.`);
}

async function bootstrap(): Promise<void> {
  const email = emailArg();
  const token = randomToken();
  const link = `${appUrl()}/invite/?token=${encodeURIComponent(token)}`;
  const statements = await render([["base", baseData], ["superadmin", superadmin(email, await sha256Hex(token), link)]], context(read()), false);
  execute(statements);
  saveLink(email, link);
}

/** A fresh invite for the bootstrap Superadmin: earlier links stop working. */
async function invite(): Promise<void> {
  const email = emailArg();
  const token = randomToken();
  const link = `${appUrl()}/invite/?token=${encodeURIComponent(token)}`;
  const now = Date.now();
  const mail = inviteEmail(link);
  const revoke = `update "invites" set "revoked_at" = ${now} where "user_id" = '${SUPERADMIN_ID}' and "accepted_at" is null and "revoked_at" is null;`;
  const statements = await render(
    [
      [
        "invite",
        async () => [
          seedRows(schema.invites, [inviteRow(email, await sha256Hex(token), now)]),
          seedRows(schema.outbox, [{ id: newId("out", now), channel: "email", recipient: email, payload: mail, status: "pending", nextAttemptAt: now, createdAt: now }]),
        ],
      ],
    ],
    context(read()),
    false,
  );
  execute([revoke, ...statements]);
  saveLink(email, link);
}

const command = process.argv[2];
const run: Record<string, () => unknown> = { vars, secrets, deploy, bootstrap, invite, wrangler: () => wrangler(process.argv.slice(3)) };
if (!command || !run[command]) {
  console.error("Usage: tsx scripts/backend-setup.ts vars|secrets|deploy|bootstrap <email>|invite <email>|wrangler <args>");
  process.exit(1);
}
Promise.resolve(run[command]!()).catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
