#!/usr/bin/env node
// Copies each theme's tokens.css from packages/design-system into public/themes,
// so the app can load exactly one theme's stylesheet and swap it at runtime
// (decision 0008). Runs before `dev` and `build`. The copies are git-ignored.

import { copyFileSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const appDir = join(dirname(fileURLToPath(import.meta.url)), "..");
const source = join(appDir, "..", "..", "packages", "design-system", "themes");
const target = join(appDir, "public", "themes");

for (const theme of ["standard", "fui"]) {
  mkdirSync(join(target, theme), { recursive: true });
  copyFileSync(join(source, theme, "tokens.css"), join(target, theme, "tokens.css"));
}
console.log("Theme tokens copied to public/themes");
