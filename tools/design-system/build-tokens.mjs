#!/usr/bin/env node
// Rebuilds packages/design-system/themes/<theme>/tokens.css from tokens.json.
// Usage: node tools/design-system/build-tokens.mjs   (or: pnpm tokens)
// tokens.json is the source of truth. Never edit tokens.css by hand.

import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const themesDir = join(root, "packages", "design-system", "themes");

const NAME = { standard: "Big Brain Standard", fui: "Big Brain FUI" };

// Shared type aliases: components use these names so they work in every theme.
const ALIASES = {
  standard: { hero: "large-title", "page-title": "title-1", section: "title-2", "panel-title": "headline", body: "body", ui: "callout", meta: "subhead", label: "footnote", "figure-lg": "figure-lg", figure: "figure" },
  fui: { hero: "display-hero", "page-title": "display-title", section: "display-section", "panel-title": "display-section", body: "body-chat", ui: "body-base", meta: "body-small", label: "label-micro", "figure-lg": "data-lg", figure: "data-base" },
};

function varsFor(tokens, themeId) {
  const out = [];
  for (const [family, value] of Object.entries(tokens)) {
    if (["name", "version", "type", "meta"].includes(family) || typeof value !== "object" || !Array.isArray(value.tokens)) continue;
    for (const tok of value.tokens) {
      let v = tok.value;
      if (v && typeof v === "object") v = themeId in v ? v[themeId] : Object.values(v)[0];
      if (typeof v === "string" && v.startsWith("{") && v.endsWith("}")) v = `var(--${v.slice(1, -1)})`;
      out.push(`  --${tok.name}: ${v};`);
    }
  }
  return out;
}

function typeVars(tokens, theme) {
  const out = [];
  for (const [k, v] of Object.entries(tokens.type.families)) out.push(`  --font-${k}: ${v};`);
  const styles = {};
  for (const g of tokens.type.groups) {
    for (const s of g.styles) {
      styles[s.name] = s;
      // fontStretch must be a keyword (semi-condensed ...) to be valid in the font shorthand.
      const stretch = s.fontStretch ? `${s.fontStretch} ` : "";
      out.push(`  --type-${s.name}: ${s.fontWeight} ${stretch}${s.fontSize}/${s.lineHeight} var(--font-${g.family});`);
      if (s.letterSpacing) out.push(`  --type-${s.name}-tracking: ${s.letterSpacing};`);
    }
  }
  out.push("  /* Shared aliases: the same names in every theme. Use these in components. */");
  for (const [alias, real] of Object.entries(ALIASES[theme])) {
    // An alias with the same name as its style would be a self-reference, which
    // computes to nothing. The style's own variable already covers it.
    if (alias === real) {
      if (!styles[real].letterSpacing) out.push(`  --type-${alias}-tracking: normal;`);
      continue;
    }
    out.push(`  --type-${alias}: var(--type-${real});`);
    out.push(`  --type-${alias}-tracking: ${styles[real].letterSpacing ?? "normal"};`);
  }
  return out;
}

// Accent colours the person can pick (Settings > Appearance). Each option
// overrides a few tokens under :root[data-accent="id"]. A value is a plain
// string, or { light, dark } in a theme with two modes. The default option
// has no overrides.
function accentCss(tokens, modes) {
  const options = tokens.accents?.options ?? [];
  const block = (selector, vars) => (vars.length ? `${selector} {\n${vars.join("\n")}\n}\n` : "");
  const vars = (opt, mode) =>
    Object.entries(opt.tokens ?? {}).map(([name, v]) => `  --${name}: ${typeof v === "object" ? v[mode] : v};`);
  let css = "";
  for (const opt of options) {
    const sel = `:root[data-accent="${opt.id}"]`;
    if (modes.length === 1) {
      css += block(sel, vars(opt, modes[0]));
      continue;
    }
    css += block(sel, vars(opt, "light"));
    const dark = vars(opt, "dark");
    if (dark.length) {
      css += `@media (prefers-color-scheme: dark) {\n  ${sel}:not([data-mode="light"]) {\n${dark.map((l) => "  " + l).join("\n")}\n  }\n}\n`;
      css += block(`${sel}[data-mode="dark"]`, dark);
    }
  }
  return css ? `\n/* Accent colours (Settings > Appearance), set with data-accent on <html>. */\n${css}` : "";
}

function tokensCss(theme, tokens) {
  const head = `/* ${NAME[theme]} tokens, generated from tokens.json by tools/design-system/build-tokens.mjs. Do not edit by hand. */\n`;
  const ids = tokens.color.themes.map((t) => t.id);
  const tv = typeVars(tokens, theme).join("\n");
  if (ids.length === 1) {
    return `${head}:root,\n[data-theme="${theme}"] {\n${varsFor(tokens, ids[0]).join("\n")}\n${tv}\n  color-scheme: dark;\n}\n${accentCss(tokens, ids)}`;
  }
  const light = varsFor(tokens, "light").join("\n");
  const dark = varsFor(tokens, "dark").join("\n");
  return (
    head +
    `/* Light is the default. data-mode="auto" (or no data-mode) follows the device; "light" or "dark" pins it. */\n` +
    `:root {\n${light}\n${tv}\n  color-scheme: light;\n}\n\n` +
    `@media (prefers-color-scheme: dark) {\n  :root:not([data-mode="light"]) {\n${dark}\n    color-scheme: dark;\n  }\n}\n\n` +
    `:root[data-mode="dark"] {\n${dark}\n  color-scheme: dark;\n}\n` +
    accentCss(tokens, ids)
  );
}

// FUI takes its palette from the HUD kit: the kit's --hud-* tokens go first in
// fui/tokens.css, and FUI's tokens.json points at them with {hud-...}.
const PREPEND = {
  fui: join(root, "packages", "hud-kit", "tokens.css"),
};

for (const theme of Object.keys(NAME)) {
  const dir = join(themesDir, theme);
  const tokens = JSON.parse(readFileSync(join(dir, "tokens.json"), "utf8"));
  const prefix = PREPEND[theme]
    ? `/* Copied from packages/hud-kit/tokens.css. Edit it there. */\n${readFileSync(PREPEND[theme], "utf8").trim()}\n\n`
    : "";
  const css = tokensCss(theme, tokens);
  const headEnd = css.indexOf("\n") + 1;
  writeFileSync(join(dir, "tokens.css"), css.slice(0, headEnd) + prefix + css.slice(headEnd));
  console.log(`wrote ${theme}/tokens.css`);
}
