/**
 * The accent colours a person can choose in Settings > Appearance, read from
 * each theme's tokens.json (the CSS values are generated from the same file
 * by tools/design-system/build-tokens.mjs). The swatch is only a picture of
 * the colour for the picker; components keep using the accent tokens.
 */
import fuiTokens from "@big-brain/design-system/themes/fui/tokens.json";
import standardTokens from "@big-brain/design-system/themes/standard/tokens.json";
import type { Theme } from "./appearance";

export interface AccentOption {
  id: string;
  name: string;
  /** Hex colour for the swatch in the picker, in light mode and in dark mode. */
  swatch: string;
  swatchDark: string;
  /** Readable colour on the swatch, for the tick on the chosen one. */
  ink: string;
  inkDark: string;
  /** Contrast figures and any caution, from tokens.json. */
  note: string;
}

interface RawOption {
  id: string;
  name: string;
  swatch: string;
  note: string;
  tokens?: Record<string, string | { light: string; dark: string }>;
  /** FUI: the colour's light-mode set (FUI's tokens are dark; light mode replaces them). */
  light?: Record<string, string>;
}

/**
 * Fill and ink tokens per theme, and their values for the default colour
 * (which overrides nothing), in light and dark.
 */
const KEYS: Record<Theme, { fill: string; ink: string; fallback: { fill: [string, string]; ink: [string, string] } }> = {
  standard: { fill: "accent", ink: "on-accent", fallback: { fill: ["#f5a524", "#ffb340"], ink: ["#1d1d1f", "#1c1917"] } },
  fui: { fill: "hud-green", ink: "hud-green-ink", fallback: { fill: ["#17d18e", "#17d18e"], ink: ["#06402b", "#06402b"] } },
};

type Value = string | { light: string; dark: string } | undefined;
const both = (v: Value, fallback: [string, string]): [string, string] =>
  v === undefined ? fallback : typeof v === "object" ? [v.light, v.dark] : [v, v];

const pick = (theme: Theme, tokens: { accents: { options: RawOption[] } }): AccentOption[] =>
  tokens.accents.options.map(({ id, name, note, tokens: values, light }) => {
    const k = KEYS[theme];
    let [swatch, swatchDark] = both(values?.[k.fill], k.fallback.fill);
    let [ink, inkDark] = both(values?.[k.ink], k.fallback.ink);
    // FUI's options are dark values with a separate light set: light swatch from it, dark from the tokens.
    if (light?.[k.fill]) swatch = light[k.fill] ?? swatch;
    if (light?.[k.ink]) ink = light[k.ink] ?? ink;
    return { id, name, note, swatch, swatchDark, ink, inkDark };
  });

export const ACCENT_OPTIONS: Record<Theme, AccentOption[]> = {
  standard: pick("standard", standardTokens),
  fui: pick("fui", fuiTokens),
};
