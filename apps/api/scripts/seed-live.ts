import { execFileSync } from "node:child_process";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { liveSeedSql } from "./seed-sql";

/*
 * Adds the live demo data (dated from today) to the local database that is already set up.
 * It does not wipe anything, so wrangler dev can keep running. Safe to run again: it replaces the same rows.
 * Run with `pnpm seed:live` from the repo root. A full reset (`pnpm setup:local`) loads it too.
 */

const root = join(import.meta.dirname, "..");
const tmp = join(root, ".wrangler", "tmp-live");

async function main(): Promise<void> {
  const statements = await liveSeedSql();
  mkdirSync(tmp, { recursive: true });
  const file = join(tmp, "live.sql");
  writeFileSync(file, statements.join("\n"));
  console.log(`Adding live demo data (${statements.filter((s) => !s.startsWith("--")).length} statements)...`);
  try {
    execFileSync(process.platform === "win32" ? "npx.cmd" : "npx", ["wrangler", "d1", "execute", "DB", "--local", `--file=${file}`], {
      cwd: root,
      stdio: "inherit",
      shell: process.platform === "win32",
    });
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
  console.log("\nLive demo data added. Refresh the app.");
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
