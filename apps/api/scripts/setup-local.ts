import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { randomBytes } from "node:crypto";
import { join } from "node:path";
import { schemaStatements } from "./schema-sql";
import { seedSql } from "./seed-sql";
import { generateVapidKeys } from "../src/lib/web-push";

/*
 * Local development from scratch: writes .dev.vars (random secrets) if missing,
 * wipes the local D1 and Durable Object state, creates the schema and loads the
 * demo data. Run with `pnpm setup:local` from the repo root.
 */

const root = join(import.meta.dirname, "..");
const devVars = join(root, ".dev.vars");
const state = join(root, ".wrangler", "state");
const tmp = join(root, ".wrangler", "tmp-setup");

function secret(): string {
  return randomBytes(32).toString("base64url");
}

async function readVars(): Promise<Record<string, string>> {
  if (!existsSync(devVars)) {
    const vapid = await generateVapidKeys();
    const lines = [
      "# Local secrets for wrangler dev. Never commit. Production uses `wrangler secret put`.",
      `AUTH_SECRET=${secret()}`,
      `PASSWORD_PEPPER=${secret()}`,
      `TOTP_ENCRYPTION_KEY=${secret()}`,
      `CRON_SECRET=${secret()}`,
      "# Demo convenience (development only): this second-step code always works.",
      "DEV_FIXED_2FA_CODE=123456",
      "# Fill empty chat conversations with the demo history.",
      "SEED_DEMO=1",
      "BREVO_API_KEY=",
      `VAPID_PUBLIC_KEY=${vapid.publicKey}`,
      `VAPID_PRIVATE_KEY=${vapid.privateKey}`,
      "VAPID_SUBJECT=mailto:admin@big-matrix.com",
      "",
    ];
    writeFileSync(devVars, lines.join("\n"));
    console.log("Wrote apps/api/.dev.vars with new random secrets.");
  }
  const vars: Record<string, string> = {};
  for (const line of readFileSync(devVars, "utf8").split(/\r?\n/)) {
    const m = /^([A-Z0-9_]+)=(.*)$/.exec(line.trim());
    if (m) vars[m[1]!] = m[2]!;
  }
  return vars;
}

function wrangler(args: string[]): void {
  execFileSync(process.platform === "win32" ? "npx.cmd" : "npx", ["wrangler", ...args], { cwd: root, stdio: "inherit", shell: process.platform === "win32" });
}

async function main(): Promise<void> {
  const vars = await readVars();
  mkdirSync(join(root, "..", "web", "out"), { recursive: true });

  for (const dir of ["d1", "do", "r2"]) rmSync(join(state, "v3", dir), { recursive: true, force: true });
  mkdirSync(tmp, { recursive: true });

  const schemaFile = join(tmp, "schema.sql");
  writeFileSync(schemaFile, (await schemaStatements()).map((s) => `${s.trim().replace(/;?$/, ";")}`).join("\n"));
  console.log("Creating the local database schema...");
  wrangler(["d1", "execute", "DB", "--local", `--file=${schemaFile}`]);

  const seedFile = join(tmp, "seed.sql");
  const statements = await seedSql(
    {
      pepper: vars.PASSWORD_PEPPER ?? "",
      totpKey: vars.TOTP_ENCRYPTION_KEY ?? "",
      iterations: Number(vars.PBKDF2_ITERATIONS ?? 20000),
    },
    // The live demo data (dated from today) goes in after the fixtures, for local review only.
    { live: true },
  );
  writeFileSync(seedFile, statements.join("\n"));
  console.log(`Loading demo data (${statements.filter((s) => !s.startsWith("--")).length} statements)...`);
  wrangler(["d1", "execute", "DB", "--local", `--file=${seedFile}`]);

  rmSync(tmp, { recursive: true, force: true });
  console.log("\nLocal database ready. Sign in as any demo person with password correct-horse-battery (second-step code 123456).");
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
