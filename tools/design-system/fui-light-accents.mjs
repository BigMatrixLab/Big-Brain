#!/usr/bin/env node
// Works out FUI's light-mode accent colours from the dark ones and writes them into
// packages/design-system/themes/fui/tokens.json as each option's "light" tokens.
// Each keeps its hue, deepened until white text on it passes 4.5:1, with a text
// shade that passes 4.5:1 on the light panel. Run: node tools/design-system/fui-light-accents.mjs
import { readFileSync, writeFileSync } from "node:fs";

const PANEL = "#eaedf0";
const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const toHex = (rgb) => `#${rgb.map((v) => v.toString(16).padStart(2, "0")).join("")}`;
const lin = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const gam = (c) => (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055);
const lum = (h) => { const [r, g, b] = hex(h).map((v) => lin(v / 255)); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
const cr = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
function toLab(h) {
  const [r, g, b] = hex(h).map((v) => lin(v / 255));
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b), m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b), s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s];
}
function fromLab([L, a, b]) {
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3, m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3, s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  const v = [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s];
  return toHex(v.map((c) => Math.round(Math.min(1, Math.max(0, gam(c))) * 255)));
}
/** The colour at lightness L, with chroma kept (and boosted a little, so deep shades stay vivid). */
const at = (lab, L) => fromLab([L, lab[1] * 1.08, lab[2] * 1.08]);
/** The lightest shade that passes `ratio` against `bg`. */
function deepen(colour, bg, ratio) {
  const lab = toLab(colour);
  for (let L = lab[0]; L > 0.2; L -= 0.005) { const c = at(lab, L); if (cr(c, bg) >= ratio) return c; }
  return at(lab, 0.2);
}

const p = "packages/design-system/themes/fui/tokens.json";
const raw = readFileSync(p, "utf8");
const j = JSON.parse(raw);
// Light hues stay bright fills with dark ink (deepened, they would all turn the same dark
// green or olive); just deep enough to show on the light panel. The rest take white ink.
const BRIGHT = new Set(["lime", "lemon", "mint", "radium", "amber", "sakura"]);
for (const o of j.accents.options) {
  const dark = o.tokens?.["hud-green"] ?? o.swatch;
  const darkInk = o.tokens?.["hud-green-ink"] ?? "#06402b";
  const bright = BRIGHT.has(o.id);
  const fill = bright ? deepen(dark, PANEL, 1.6) : deepen(dark, "#ffffff", 4.6);
  const ink = bright ? darkInk : "#ffffff";
  const text = deepen(dark, PANEL, 4.8);
  const lab = toLab(fill);
  const glow = at(lab, lab[0] + (bright ? 0.04 : 0.07));
  const [r, g, b] = hex(fill);
  o.light = { "hud-green": fill, "hud-green-bright": glow, "hud-green-text": text, "hud-green-ink": ink, "hud-green-soft": `rgba(${r}, ${g}, ${b}, ${bright ? 0.2 : 0.12})` };
  o.lightNote = `Light mode: ink on ${fill} ${cr(fill, ink).toFixed(1)}:1, text ${text} ${cr(text, PANEL).toFixed(1)}:1 on the panel.`;
  console.log(o.id.padEnd(8), dark, "->", fill, "ink", cr(fill, ink).toFixed(1), "text", text, cr(text, PANEL).toFixed(1));
}
writeFileSync(p, JSON.stringify(j, null, 2) + (raw.endsWith("\n") ? "\n" : ""));
