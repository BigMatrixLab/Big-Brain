/**
 * Theme, mode and accent colour (decision 0008). Standard is the default. Both
 * themes come in light and dark (FUI's light mode is built by scripts/fui-light.mjs). Each theme keeps its own accent colour. The choice lives in
 * localStorage (and the profile) and is applied before first paint by the
 * inline script from `themeBootstrapScript`.
 */

import { DEFAULT_ACCENTS, FUI_ACCENTS, STANDARD_ACCENTS, type AccentPrefs } from "@big-brain/types";

export const THEMES = ["standard", "fui"] as const;
export type Theme = (typeof THEMES)[number];

export const MODES = ["auto", "light", "dark"] as const;
export type Mode = (typeof MODES)[number];

export interface Appearance {
  theme: Theme;
  mode: Mode;
  accent: AccentPrefs;
}

/** Someone new starts on dark Standard in green; Settings > Appearance changes it. */
export const DEFAULT_APPEARANCE: Appearance = { theme: "standard", mode: "dark", accent: DEFAULT_ACCENTS };

export const STORAGE_KEYS = {
  theme: "bb.theme",
  mode: "bb.mode",
  accentStandard: "bb.accent.standard",
  accentFui: "bb.accent.fui",
} as const;

/** Accent ids each theme accepts. */
export const ACCENTS: Record<Theme, readonly string[]> = { standard: STANDARD_ACCENTS, fui: FUI_ACCENTS };

/** Each theme's stylesheets, copied into public/themes by scripts/sync-themes.mjs. */
const REV = process.env.NEXT_PUBLIC_THEME_REV ? `?v=${process.env.NEXT_PUBLIC_THEME_REV}` : "";
export const THEME_STYLESHEETS: Record<Theme, readonly string[]> = {
  standard: [`/themes/standard/tokens.css${REV}`, `/themes/standard/components.css${REV}`],
  fui: [`/themes/fui/tokens.css${REV}`, `/themes/fui/components.css${REV}`],
};

export function parseAccents(standard: unknown, fui: unknown): AccentPrefs {
  return {
    standard: ACCENTS.standard.includes(standard as string) ? (standard as AccentPrefs["standard"]) : DEFAULT_ACCENTS.standard,
    fui: ACCENTS.fui.includes(fui as string) ? (fui as AccentPrefs["fui"]) : DEFAULT_ACCENTS.fui,
  };
}

export function parseAppearance(theme: unknown, mode: unknown, accentStandard?: unknown, accentFui?: unknown): Appearance {
  return {
    theme: THEMES.includes(theme as Theme) ? (theme as Theme) : DEFAULT_APPEARANCE.theme,
    mode: MODES.includes(mode as Mode) ? (mode as Mode) : DEFAULT_APPEARANCE.mode,
    accent: parseAccents(accentStandard, accentFui),
  };
}

export function readStoredAppearance(storage: Pick<Storage, "getItem"> | undefined): Appearance {
  try {
    return parseAppearance(
      storage?.getItem(STORAGE_KEYS.theme),
      storage?.getItem(STORAGE_KEYS.mode),
      storage?.getItem(STORAGE_KEYS.accentStandard),
      storage?.getItem(STORAGE_KEYS.accentFui),
    );
  } catch {
    return DEFAULT_APPEARANCE;
  }
}

export function storeAppearance(storage: Pick<Storage, "setItem"> | undefined, appearance: Appearance): void {
  try {
    storage?.setItem(STORAGE_KEYS.theme, appearance.theme);
    storage?.setItem(STORAGE_KEYS.mode, appearance.mode);
    storage?.setItem(STORAGE_KEYS.accentStandard, appearance.accent.standard);
    storage?.setItem(STORAGE_KEYS.accentFui, appearance.accent.fui);
  } catch {
    // Storage can be blocked (private windows). The choice still applies to this tab.
  }
}

/**
 * Sets data-theme, data-mode and data-accent on <html> and enables only the
 * active theme's stylesheet. Both stylesheets are in the static HTML so the
 * first paint is never blocked on a fetch; the inactive one is disabled.
 */
export function applyAppearance(doc: Document, appearance: Appearance): void {
  const root = doc.documentElement;
  root.setAttribute("data-theme", appearance.theme);
  root.setAttribute("data-mode", appearance.mode);
  root.setAttribute("data-accent", appearance.accent[appearance.theme]);
  doc.querySelectorAll<HTMLLinkElement>("link[data-bb-theme]").forEach((link) => {
    link.disabled = link.getAttribute("data-bb-theme") !== appearance.theme;
  });
}

/**
 * Inline <head> script. It must be self-contained (no imports), so it repeats
 * the parsing rules above in plain ES5. appearance.test.ts runs it against a
 * fake document to keep the two in step.
 */
export const themeBootstrapScript = `(function(){var t="${DEFAULT_APPEARANCE.theme}",m="${DEFAULT_APPEARANCE.mode}",a={standard:"${DEFAULT_ACCENTS.standard}",fui:"${DEFAULT_ACCENTS.fui}"},o=${JSON.stringify(ACCENTS)};try{var s=localStorage.getItem("${STORAGE_KEYS.theme}");if(${JSON.stringify(THEMES)}.indexOf(s)>-1)t=s;var n=localStorage.getItem("${STORAGE_KEYS.mode}");if(${JSON.stringify(MODES)}.indexOf(n)>-1)m=n;var x=localStorage.getItem("${STORAGE_KEYS.accentStandard}");if(o.standard.indexOf(x)>-1)a.standard=x;var y=localStorage.getItem("${STORAGE_KEYS.accentFui}");if(o.fui.indexOf(y)>-1)a.fui=y}catch(e){}var r=document.documentElement;r.setAttribute("data-theme",t);r.setAttribute("data-mode",m);r.setAttribute("data-accent",a[t]);var l=document.querySelectorAll("link[data-bb-theme]");for(var i=0;i<l.length;i++)l[i].disabled=l[i].getAttribute("data-bb-theme")!==t})();`;
