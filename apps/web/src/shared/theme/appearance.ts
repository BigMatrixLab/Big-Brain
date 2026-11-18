/**
 * Theme and mode (decision 0008). Standard is the default; FUI is dark only.
 * The choice lives in localStorage (and later the profile) and is applied
 * before first paint by the inline script from `themeBootstrapScript`.
 */

export const THEMES = ["standard", "fui"] as const;
export type Theme = (typeof THEMES)[number];

export const MODES = ["auto", "light", "dark"] as const;
export type Mode = (typeof MODES)[number];

export interface Appearance {
  theme: Theme;
  mode: Mode;
}

export const DEFAULT_APPEARANCE: Appearance = { theme: "standard", mode: "auto" };

export const STORAGE_KEYS = { theme: "bb.theme", mode: "bb.mode" } as const;

/** Each theme's stylesheets, copied into public/themes by scripts/sync-themes.mjs. */
export const THEME_STYLESHEETS: Record<Theme, readonly string[]> = {
  standard: ["/themes/standard/tokens.css", "/themes/standard/components.css"],
  fui: ["/themes/fui/tokens.css", "/themes/fui/components.css"],
};

export function parseAppearance(theme: unknown, mode: unknown): Appearance {
  return {
    theme: THEMES.includes(theme as Theme) ? (theme as Theme) : DEFAULT_APPEARANCE.theme,
    mode: MODES.includes(mode as Mode) ? (mode as Mode) : DEFAULT_APPEARANCE.mode,
  };
}

export function readStoredAppearance(storage: Pick<Storage, "getItem"> | undefined): Appearance {
  try {
    return parseAppearance(storage?.getItem(STORAGE_KEYS.theme), storage?.getItem(STORAGE_KEYS.mode));
  } catch {
    return DEFAULT_APPEARANCE;
  }
}

export function storeAppearance(storage: Pick<Storage, "setItem"> | undefined, appearance: Appearance): void {
  try {
    storage?.setItem(STORAGE_KEYS.theme, appearance.theme);
    storage?.setItem(STORAGE_KEYS.mode, appearance.mode);
  } catch {
    // Storage can be blocked (private windows). The choice still applies to this tab.
  }
}

/**
 * Sets data-theme and data-mode on <html> and enables only the active theme's
 * stylesheet. Both stylesheets are in the static HTML so the first paint is
 * never blocked on a fetch; the inactive one is disabled.
 */
export function applyAppearance(doc: Document, appearance: Appearance): void {
  const root = doc.documentElement;
  root.setAttribute("data-theme", appearance.theme);
  root.setAttribute("data-mode", appearance.mode);
  doc.querySelectorAll<HTMLLinkElement>("link[data-bb-theme]").forEach((link) => {
    link.disabled = link.getAttribute("data-bb-theme") !== appearance.theme;
  });
}

/**
 * Inline <head> script. It must be self-contained (no imports), so it repeats
 * the parsing rules above in plain ES5. appearance.test.ts runs it against a
 * fake document to keep the two in step.
 */
export const themeBootstrapScript = `(function(){var t="${DEFAULT_APPEARANCE.theme}",m="${DEFAULT_APPEARANCE.mode}";try{var s=localStorage.getItem("${STORAGE_KEYS.theme}");if(${JSON.stringify(THEMES)}.indexOf(s)>-1)t=s;var n=localStorage.getItem("${STORAGE_KEYS.mode}");if(${JSON.stringify(MODES)}.indexOf(n)>-1)m=n}catch(e){}var r=document.documentElement;r.setAttribute("data-theme",t);r.setAttribute("data-mode",m);var l=document.querySelectorAll("link[data-bb-theme]");for(var i=0;i<l.length;i++)l[i].disabled=l[i].getAttribute("data-bb-theme")!==t})();`;
