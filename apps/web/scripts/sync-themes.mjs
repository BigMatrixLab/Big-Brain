#!/usr/bin/env node
// Copies each theme's tokens.css and components.css from packages/design-system
// into public/themes, so the app can load exactly one theme at a time and swap
// it at runtime (decisions 0008 and 0010). Runs before `dev` and `build`.
// The copies are git-ignored: edit packages/design-system instead.
//
// components.css is wrapped in Tailwind's `components` layer, with the layer
// order declared first, so Tailwind utilities can still adjust a bb- element
// and preflight never overrides the component styles.

import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { flipTokens, lightAccents, lightBlock, wrapNeutrals } from "./fui-light.mjs";

const appDir = join(dirname(fileURLToPath(import.meta.url)), "..");
const source = join(appDir, "..", "..", "packages", "design-system", "themes");
const target = join(appDir, "public", "themes");
const overrides = readFileSync(join(appDir, "src", "styles", "component-overrides.css"), "utf8");
// Voice rooms (decision 0016): one shared layout for both themes, theme tokens with fallbacks.
const voice = readFileSync(join(appDir, "src", "styles", "voice.css"), "utf8");

// Standard's v4 layers (standard-v4-plan.md), after components.css in this order. A missing file is skipped.
const STANDARD_V4 = ["base", "shell", "nav", "charts", "cards", "forms", "overlays", "frame", "states", "content", "home", "shape", "links", "sections", "viz"];

for (const theme of ["standard", "fui"]) {
  mkdirSync(join(target, theme), { recursive: true });
  copyFileSync(join(source, theme, "tokens.css"), join(target, theme, "tokens.css"));
  const components = readFileSync(join(source, theme, "components.css"), "utf8");
  // Standard adds the approved voice and chat look on top: ink and glass tokens, then its voice layer.
  const standardVoice = theme === "standard" ? ["voice-tokens.css", "voice.css"].map((f) => readFileSync(join(source, theme, "v4", f), "utf8")).join("\n") : "";
  const v4 =
    theme === "standard"
      ? STANDARD_V4.map((n) => join(source, theme, "v4", `${n}.css`)).filter((f) => existsSync(f)).map((f) => readFileSync(f, "utf8")).join("\n")
      : "";
  // The note reader (markdown-doc.css) is shared: both themes get it, built from tokens only.
  const markdownDoc = readFileSync(join(source, "standard", "v4", "markdown-doc.css"), "utf8");
  // The rich text editor (rich-editor.css) is shared too, and sits right after the reader it mirrors.
  const richEditor = readFileSync(join(source, "standard", "v4", "rich-editor.css"), "utf8");
  // The compact chat editor (chat-editor.css) follows it and reuses the message look.
  const chatEditor = readFileSync(join(source, "standard", "v4", "chat-editor.css"), "utf8");
  let body = `${components}\n${overrides}\n${voice}\n${v4 ? `${v4}\n` : ""}${standardVoice}\n${markdownDoc}\n${richEditor}\n${chatEditor}`;
  let light = "";
  if (theme === "fui") {
    // FUI light mode: neutral literals become var(--fl-N, literal), and a light block
    // (outside the layer, so it beats tokens.css) defines them. See scripts/fui-light.mjs.
    const wrapped = wrapNeutrals(body);
    body = wrapped.css;
    const tokens = flipTokens(readFileSync(join(source, theme, "tokens.css"), "utf8"));
    const accents = lightAccents(readFileSync(join(source, theme, "tokens.json"), "utf8"));
    const hand = `${accents}\n${readFileSync(join(appDir, "src", "styles", "fui-light.css"), "utf8")}`;
    light = `\n${lightBlock(tokens, wrapped.vars, hand)}\n`;
  }
  writeFileSync(
    join(target, theme, "components.css"),
    `@layer theme, base, components, utilities;\n@layer components {\n${body}\n}\n${light}`,
  );
}
console.log("Theme stylesheets copied to public/themes");

// Country flags for the phone field (country-flag-icons, MIT), served as small static SVGs
// so no flag set lands in a JavaScript bundle. Emoji flags do not show on Windows.
const flagSource = join(appDir, "node_modules", "country-flag-icons", "3x2");
const flagTarget = join(appDir, "public", "flags");
mkdirSync(flagTarget, { recursive: true });
let flags = 0;
for (const file of readdirSync(flagSource)) {
  if (!file.endsWith(".svg")) continue;
  copyFileSync(join(flagSource, file), join(flagTarget, file));
  flags += 1;
}
console.log(`${flags} country flags copied to public/flags`);
