// Points git at the repo's own hooks (.githooks). Runs on `pnpm install` (the "prepare" script).
// Skips quietly outside a git checkout, for example in a downloaded archive.
import { execFileSync } from "node:child_process";

try {
  execFileSync("git", ["rev-parse", "--is-inside-work-tree"], { stdio: "ignore" });
  execFileSync("git", ["config", "core.hooksPath", ".githooks"], { stdio: "ignore" });
  console.log("Git hooks enabled: checks run before every push, and new packages install after a pull (.githooks).");
} catch {
  // Not a git checkout, or git is not installed. Nothing to do.
}
