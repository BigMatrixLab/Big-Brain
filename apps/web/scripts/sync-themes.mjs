#!/usr/bin/env node
// Copies each theme's tokens.css and components.css from packages/design-system
// into public/themes, so the app can load exactly one theme at a time and swap
// it at runtime (decisions 0008 and 0010). Runs before `dev` and `build`.
// The copies are git-ignored: edit packages/design-system instead.
//
// components.css is wrapped in Tailwind's `components` layer, with the layer
// order declared first, so Tailwind utilities can still adjust a bb- element
// and preflight never overrides the component styles.

import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const appDir = join(dirname(fileURLToPath(import.meta.url)), "..");
const source = join(appDir, "..", "..", "packages", "design-system", "themes");
const target = join(appDir, "public", "themes");
const overrides = readFileSync(join(appDir, "src", "styles", "component-overrides.css"), "utf8");
// Voice rooms (decision 0016): shared layout for both themes, before Standard's v4 layers.
const voice = readFileSync(join(appDir, "src", "styles", "voice.css"), "utf8");

// Standard's v4 redesign layers (decision 0014), appended after components.css in this
// order. A missing file is skipped, so a batch can land on its own.
const STANDARD_V4 = ["base", "shell", "nav", "charts", "cards", "forms", "overlays", "voice"];

function v4Layers(theme) {
  if (theme !== "standard") return "";
  return STANDARD_V4.map((name) => join(source, theme, "v4", `${name}.css`))
    .filter((file) => existsSync(file))
    .map((file) => readFileSync(file, "utf8"))
    .join("\n");
}

for (const theme of ["standard", "fui"]) {
  mkdirSync(join(target, theme), { recursive: true });
  copyFileSync(join(source, theme, "tokens.css"), join(target, theme, "tokens.css"));
  const components = readFileSync(join(source, theme, "components.css"), "utf8");
  writeFileSync(
    join(target, theme, "components.css"),
    `@layer theme, base, components, utilities;\n@layer components {\n${components}\n${overrides}\n${voice}\n${v4Layers(theme)}\n}\n`,
  );
}
console.log("Theme stylesheets copied to public/themes");
