// FUI light mode, built from the dark stylesheet when the themes are synced.
//
// FUI is drawn dark: a near-black void, glass panels, pale text, and many
// colours written straight into the CSS. Light mode keeps every rule and
// flips the neutrals instead:
//
//   - Every neutral colour literal in a declaration (greys and teal-greys,
//     solid or see-through) is wrapped as var(--fl-N, <literal>). Dark mode
//     never defines --fl-N, so it keeps the literal; light mode defines it
//     as the same colour with its lightness turned round (near-black void ->
//     near-white page, pale text -> dark text, light glass -> dark tint).
//   - Every token in tokens.css :root that holds a neutral literal gets the
//     same flip in the light block.
//   - Saturated colours (accents, traffic lights, role colours) are kept;
//     hand-written rules in src/styles/fui-light.css darken the ones used as
//     text so they read on a light page.
//   - Masks, black shadows and `content` are left alone.
//
// Light mode applies with data-mode="light", or data-mode="auto" when the
// device prefers light.

const HEX = /#(?:[0-9a-fA-F]{8}|[0-9a-fA-F]{6}|[0-9a-fA-F]{3,4})\b/g;
const RGB = /rgba?\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})\s*(?:,\s*([\d.]+)\s*)?\)/g;
const COLOUR = new RegExp(`${HEX.source}|${RGB.source}`, "g");

// ---------- Colour maths (sRGB <-> OKLab) ----------
const toLinear = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const toGamma = (c) => (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055);

function rgbToOklab([r, g, b]) {
  const [lr, lg, lb] = [r, g, b].map((v) => toLinear(v / 255));
  const l = Math.cbrt(0.4122214708 * lr + 0.5363325363 * lg + 0.0514459929 * lb);
  const m = Math.cbrt(0.2119034982 * lr + 0.6806995451 * lg + 0.1073969566 * lb);
  const s = Math.cbrt(0.0883024619 * lr + 0.2817188376 * lg + 0.6299787005 * lb);
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ];
}

function oklabToRgb([L, a, b]) {
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  const lin = [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ];
  return lin.map((v) => Math.round(Math.min(1, Math.max(0, toGamma(v))) * 255));
}

function parse(literal) {
  if (literal.startsWith("#")) {
    let h = literal.slice(1);
    if (h.length <= 4) h = [...h].map((c) => c + c).join("");
    const n = (i) => parseInt(h.slice(i, i + 2), 16);
    return { rgb: [n(0), n(2), n(4)], alpha: h.length === 8 ? n(6) / 255 : 1 };
  }
  const m = /rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*(?:,\s*([\d.]+)\s*)?\)/.exec(literal);
  return m ? { rgb: [Number(m[1]), Number(m[2]), Number(m[3])], alpha: m[4] === undefined ? 1 : Number(m[4]) } : null;
}

const fmt = ({ rgb, alpha }) => (alpha >= 1 ? `#${rgb.map((v) => v.toString(16).padStart(2, "0")).join("")}` : `rgba(${rgb.join(", ")}, ${+alpha.toFixed(3)})`);

/**
 * The light-mode version of a colour literal, or null to keep it.
 * Neutrals (low chroma) have their lightness turned round so the dark
 * theme's range (void about 0.13, pale text about 0.92) lands on a light
 * page (void about 0.975, text about 0.22). Saturated colours are kept.
 */
export function flipColour(literal) {
  const c = parse(literal);
  if (!c) return null;
  const [L, a, b] = rgbToOklab(c.rgb);
  const chroma = Math.hypot(a, b);
  // Black shadows stay black, but lighter on a light page.
  if (c.rgb.every((v) => v === 0)) return c.alpha < 1 ? fmt({ rgb: [0, 0, 0], alpha: c.alpha * 0.4 }) : null;
  if (chroma > 0.07) return null;
  const L2 = Math.min(0.99, Math.max(0.12, 1.105 - 0.962 * L));
  return fmt({ rgb: oklabToRgb([L2, a * 0.9, b * 0.9]), alpha: c.alpha });
}

/** Replaces each colour literal in a declaration value with its light version (or null when nothing changes). */
function flipValue(value) {
  let changed = false;
  const out = value.replace(COLOUR, (lit) => {
    const next = flipColour(lit);
    if (!next || next.toLowerCase() === lit.toLowerCase()) return lit;
    changed = true;
    return next;
  });
  return changed ? out : null;
}

const SKIP_PROPS = /^(-webkit-)?mask|^content$|^font|^counter|^animation|^transition|^clip-path$/;

/**
 * Wraps neutral colour literals in `css` as var(--fl-N, literal) and returns
 * the light value for each --fl-N. Works on innermost declaration blocks.
 */
export function wrapNeutrals(css, start = 0) {
  const vars = new Map();
  const byLiteral = new Map();
  let n = start;
  const out = css.replace(/\{([^{}]*)\}/g, (block, body) => {
    // A declaration may follow a comment: "/* why */ color: #fff".
    const next = body.replace(/(^|;)((?:\s|\/\*[\s\S]*?\*\/)*)([-\w]+)(\s*:)([^;]*)/g, (decl, sep, ws, prop, colon, value) => {
      if (SKIP_PROPS.test(prop) || !COLOUR.test(value)) {
        COLOUR.lastIndex = 0;
        return decl;
      }
      COLOUR.lastIndex = 0;
      const wrapped = value.replace(COLOUR, (lit) => {
        const light = flipColour(lit);
        if (!light || light.toLowerCase() === lit.toLowerCase()) return lit;
        const key = lit.toLowerCase().replace(/\s+/g, "");
        let name = byLiteral.get(key);
        if (!name) {
          name = `--fl-${(n += 1)}`;
          byLiteral.set(key, name);
          vars.set(name, light);
        }
        return `var(${name}, ${lit})`;
      });
      return `${sep}${ws}${prop}${colon}${wrapped}`;
    });
    return `{${next}}`;
  });
  return { css: out, vars, next: n };
}

/** Light values for tokens.css custom properties that hold neutral literals (first :root blocks only, not accent blocks). */
export function flipTokens(tokensCss) {
  const out = new Map();
  const blocks = tokensCss.match(/(?:^|\n)\s*:root(?:,\s*\[data-theme="fui"\])?\s*\{[^}]*\}/g) ?? [];
  for (const block of blocks) {
    for (const m of block.matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)) {
      // Ink is text on a bright fill (an accent button, a red tag): it stays dark in both modes.
      if (/-ink$/.test(m[1])) continue;
      const flipped = flipValue(m[2]);
      if (flipped) out.set(m[1], flipped.trim());
    }
  }
  return out;
}

/** The light block: the flipped tokens and --fl-N values, for data-mode="light" and for "auto" on a light device. */
export function lightBlock(tokenVars, wrapVars, handWritten) {
  const decls = [...tokenVars, ...wrapVars].map(([k, v]) => `  ${k}: ${v};`).join("\n");
  const body = `${decls}\n  color-scheme: light;`;
  // Hand-written rules start their selectors with @light; each copy gets the right root.
  const hand = (root) => handWritten.replace(/@light\b/g, root);
  return [
    "/* ---------- FUI light mode (generated by apps/web/scripts/fui-light.mjs) ---------- */",
    `:root[data-mode="light"] {\n${body}\n}`,
    hand(':root[data-mode="light"]'),
    `@media (prefers-color-scheme: light) {\n:root[data-mode="auto"] {\n${body}\n}\n${hand(':root[data-mode="auto"]')}\n}`,
  ].join("\n");
}

/**
 * Light-mode accent colours from tokens.json: every option's "light" tokens, as
 * "@light[data-accent=id]" rules (the default one also on "@light" itself).
 */
export function lightAccents(tokensJson) {
  const options = JSON.parse(tokensJson).accents?.options ?? [];
  const block = (sel, tokens) => `${sel} {\n${Object.entries(tokens).map(([k, v]) => `  --${k}: ${v};`).join("\n")}\n}`;
  const def = JSON.parse(tokensJson).accents?.default;
  return options
    .filter((o) => o.light)
    .flatMap((o) => [o.id === def ? block("@light", o.light) : null, block(`@light[data-accent="${o.id}"]`, o.light)])
    .filter(Boolean)
    .join("\n");
}