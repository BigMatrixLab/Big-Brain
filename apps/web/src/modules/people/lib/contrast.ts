/**
 * Contrast checks for role colours. A role colour tints the person's name on
 * every surface, in light and dark mode, so the Roles page checks it against
 * both (WCAG 2.2 AA: 4.5:1 for text).
 *
 * The two backgrounds mirror the Standard `--surface` token in light and dark
 * mode. They are data for this calculation, not styling: the inactive mode's
 * tokens are not loaded, so they cannot be read from CSS at runtime.
 */

export const NAME_CONTRAST = 4.5;
export const LIGHT_BACKGROUND = "#ffffff";
export const DARK_BACKGROUND = "#1c1c1e";

export type Rgb = readonly [number, number, number];

const HEX6 = /^#?([0-9a-f]{6})$/i;
const HEX3 = /^#?([0-9a-f]{3})$/i;

/** "#0e7490" or "#0e7" to [14, 116, 144]. Null for anything else. */
export function parseHex(input: string): Rgb | null {
  const value = input.trim();
  const short = HEX3.exec(value)?.[1];
  const long = HEX6.exec(value)?.[1] ?? (short ? [...short].map((c) => c + c).join("") : undefined);
  if (!long) return null;
  return [0, 2, 4].map((i) => parseInt(long.slice(i, i + 2), 16)) as unknown as Rgb;
}

/** Normalises "#0E7" or "0e7490" to "#0e7490". Null when it is not a colour. */
export function normaliseHex(input: string): string | null {
  const rgb = parseHex(input);
  return rgb ? toHex(rgb) : null;
}

export function toHex([r, g, b]: Rgb): string {
  return `#${[r, g, b].map((v) => Math.round(Math.min(255, Math.max(0, v))).toString(16).padStart(2, "0")).join("")}`;
}

/** WCAG relative luminance, 0 (black) to 1 (white). */
export function relativeLuminance([r, g, b]: Rgb): number {
  const channel = (v: number) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
}

/** WCAG contrast ratio between two colours, 1 to 21. */
export function contrastRatio(a: string | Rgb, b: string | Rgb): number {
  const ra = typeof a === "string" ? parseHex(a) : a;
  const rb = typeof b === "string" ? parseHex(b) : b;
  if (!ra || !rb) return 1;
  const la = relativeLuminance(ra);
  const lb = relativeLuminance(rb);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

/** "4.5:1". Rounded down, so a ratio that fails never reads as 4.5. */
export function formatRatio(ratio: number): string {
  return `${(Math.floor(ratio * 10) / 10).toFixed(1)}:1`;
}

// ---------- HSL, to change lightness while keeping the hue ----------

type Hsl = [h: number, s: number, l: number];

function rgbToHsl([r, g, b]: Rgb): Hsl {
  const [rs, gs, bs] = [r / 255, g / 255, b / 255];
  const max = Math.max(rs, gs, bs);
  const min = Math.min(rs, gs, bs);
  const l = (max + min) / 2;
  if (max === min) return [0, 0, l];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  const h = max === rs ? (gs - bs) / d + (gs < bs ? 6 : 0) : max === gs ? (bs - rs) / d + 2 : (rs - gs) / d + 4;
  return [h / 6, s, l];
}

function hslToRgb([h, s, l]: Hsl): Rgb {
  if (s === 0) return [l * 255, l * 255, l * 255];
  const hue = (p: number, q: number, t: number) => {
    const u = t < 0 ? t + 1 : t > 1 ? t - 1 : t;
    if (u < 1 / 6) return p + (q - p) * 6 * u;
    if (u < 1 / 2) return q;
    if (u < 2 / 3) return p + (q - p) * (2 / 3 - u) * 6;
    return p;
  };
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  return [hue(p, q, h + 1 / 3) * 255, hue(p, q, h) * 255, hue(p, q, h - 1 / 3) * 255];
}

function withLightness(rgb: Rgb, l: number): string {
  const [h, s] = rgbToHsl(rgb);
  return toHex(hslToRgb([h, s, Math.min(1, Math.max(0, l))]));
}

const STEP = 0.005;

/**
 * The lightest shade of the same hue that still reaches 4.5:1 on the light
 * background. It is the most readable choice on dark backgrounds that does not
 * give up light mode. Null when the colour is not valid.
 */
export function bestRoleShade(hex: string): string | null {
  const rgb = parseHex(hex);
  if (!rgb) return null;
  const passes = (candidate: string) => contrastRatio(candidate, LIGHT_BACKGROUND) >= NAME_CONTRAST;
  let l = rgbToHsl(rgb)[2];
  // Too light: darken until it passes.
  while (!passes(withLightness(rgb, l)) && l > 0) l -= STEP;
  // Passes: lighten while it still passes.
  while (l + STEP <= 1 && passes(withLightness(rgb, l + STEP))) l += STEP;
  return withLightness(rgb, l);
}

export interface ContrastSide {
  ratio: number;
  passes: boolean;
}

export type RoleColorAdvice =
  /** Readable on both. */
  | { kind: "pass" }
  /** Fails on light backgrounds: suggest a darker shade. */
  | { kind: "too-light"; suggestion: string; suggestionDark: number }
  /** Passes on light but reads below 3:1 on dark; a lighter shade still passes on light and reads better on dark. */
  | { kind: "too-dark"; suggestion: string; suggestionDark: number }
  /** Passes on light and reads at 3:1 or more on dark (or no lighter shade would help). */
  | { kind: "passes-light" };

export interface RoleColorCheck {
  hex: string;
  light: ContrastSide;
  dark: ContrastSide;
  advice: RoleColorAdvice;
}

/**
 * No single colour reaches 4.5:1 on both the light and the dark surface (the
 * best possible is about 4.1:1), so light mode, the default, must pass and dark
 * mode gets a warning only below 3:1, the WCAG floor for large text and
 * interface parts, when a lighter shade would clearly help.
 */
export const DARK_FLOOR = 3;
/** A dark-mode gain below this is not worth suggesting a change. */
const WORTHWHILE_GAIN = 0.3;

/** Checks a role colour on light and dark backgrounds and suggests a better shade. Null for an invalid colour. */
export function checkRoleColor(input: string): RoleColorCheck | null {
  const hex = normaliseHex(input);
  if (!hex) return null;
  const side = (bg: string): ContrastSide => {
    const ratio = contrastRatio(hex, bg);
    return { ratio, passes: ratio >= NAME_CONTRAST };
  };
  const light = side(LIGHT_BACKGROUND);
  const dark = side(DARK_BACKGROUND);
  const result = (advice: RoleColorAdvice): RoleColorCheck => ({ hex, light, dark, advice });

  if (light.passes && dark.passes) return result({ kind: "pass" });
  const suggestion = bestRoleShade(hex) ?? hex;
  const suggestionDark = contrastRatio(suggestion, DARK_BACKGROUND);
  if (!light.passes) return result({ kind: "too-light", suggestion, suggestionDark });
  if (dark.ratio < DARK_FLOOR && suggestionDark - dark.ratio >= WORTHWHILE_GAIN) return result({ kind: "too-dark", suggestion, suggestionDark });
  return result({ kind: "passes-light" });
}
