/**
 * Small pictures of each theme for the Appearance choice cards.
 *
 * Only the active theme's tokens are loaded (decision 0008), so a live preview
 * of the other theme cannot be drawn with token utilities. These are images,
 * not component styling: their colours copy the values in
 * packages/design-system/themes/<theme>/tokens.json. Update them with the tokens.
 */

interface Palette {
  bg: string;
  surface: string;
  separator: string;
  text: string;
  muted: string;
  accent: string;
  accentSoft: string;
  /** FUI's background grid lines. */
  grid?: string;
}

const STANDARD_LIGHT: Palette = {
  bg: "#f5f5f7",
  surface: "#ffffff",
  separator: "#e5e5ea",
  text: "#1d1d1f",
  muted: "#6e6e73",
  accent: "#f5a524",
  accentSoft: "rgba(245,165,36,0.18)",
};

const STANDARD_DARK: Palette = {
  bg: "#0b0b0c",
  surface: "#1c1c1e",
  separator: "#38383a",
  text: "#f5f5f7",
  muted: "#a1a1a6",
  accent: "#ffb340",
  accentSoft: "rgba(255,179,64,0.18)",
};

/** FUI's colours come from packages/hud-kit/tokens.css. */
const FUI: Palette = {
  bg: "#08090b",
  surface: "#0d0f11",
  separator: "#2b3135",
  text: "#dfe6ec",
  muted: "#8b98a4",
  accent: "#17d18e",
  accentSoft: "rgba(23,209,142,0.14)",
  grid: "rgba(26,58,42,0.22)",
};

/** FUI light mode: the flipped neutrals built by apps/web/scripts/fui-light.mjs. */
const FUI_LIGHT: Palette = {
  bg: "#f4f5f8",
  surface: "#eaedf0",
  separator: "#bac1c6",
  text: "#161b1f",
  muted: "#4e5963",
  accent: "#17d18e",
  accentSoft: "rgba(23,209,142,0.14)",
  grid: "rgba(30,50,50,0.06)",
};
/** HUD kit extras used only in the FUI picture. */
const HUD_LIGHT = {
  select: "#4a4e4f",
  onSelect: "#b3bcbc",
  frame: "#6d7978",
  frameBright: "#4e585a",
  hatchInk: "#49565a",
  band: "rgba(41,60,56,0.14)",
  bandHatch: "rgba(48,68,64,0.13)",
  id: "rgba(55,81,77,0.55)",
};
const HUD = {
  select: "#9da3a4",
  onSelect: "#2f3737",
  frame: "#4f5a5c",
  frameBright: "#8e9a9c",
  hatchInk: "#8e9ea3",
  band: "rgba(170,195,190,0.14)",
  bandHatch: "rgba(160,185,180,0.22)",
  id: "rgba(140,172,166,0.55)",
};

/** Standard: rounded panels, soft lines, amber accent. */
function standardScene(p: Palette): string {
  return `
<rect width="200" height="120" fill="${p.bg}"/>
<rect width="46" height="120" fill="${p.surface}"/>
<line x1="46.5" y1="0" x2="46.5" y2="120" stroke="${p.separator}"/>
<rect x="8" y="10" width="11" height="11" rx="3" fill="${p.accent}"/>
<rect x="6" y="30" width="34" height="10" rx="5" fill="${p.accentSoft}"/>
<rect x="10" y="33.5" width="20" height="3" rx="1.5" fill="${p.text}"/>
<rect x="10" y="48" width="22" height="3" rx="1.5" fill="${p.muted}" opacity="0.6"/>
<rect x="10" y="58" width="26" height="3" rx="1.5" fill="${p.muted}" opacity="0.6"/>
<rect x="10" y="68" width="18" height="3" rx="1.5" fill="${p.muted}" opacity="0.6"/>
<rect x="58" y="12" width="64" height="7" rx="3.5" fill="${p.text}"/>
<rect x="58" y="28" width="132" height="60" rx="10" fill="${p.surface}" stroke="${p.separator}"/>
<rect x="68" y="40" width="64" height="5" rx="2.5" fill="${p.text}" opacity="0.85"/>
<rect x="68" y="53" width="104" height="4" rx="2" fill="${p.muted}" opacity="0.55"/>
<rect x="68" y="62" width="86" height="4" rx="2" fill="${p.muted}" opacity="0.55"/>
<rect x="68" y="71" width="94" height="4" rx="2" fill="${p.muted}" opacity="0.55"/>
<rect x="58" y="97" width="48" height="14" rx="7" fill="${p.accent}"/>`;
}

/**
 * FUI (the HUD kit look): faint diagonal stripes, a panel with a hatched
 * header band and a segmented outline (dashed top-right, bright bottom-left
 * bracket), the current nav item in pale grey, a signal green button.
 */
function fuiScene(p: Palette, HUD: Hud, id: string): string {
  const stripes = Array.from({ length: 14 }, (_, i) => `<line x1="${i * 22 - 60}" y1="0" x2="${i * 22 + 60}" y2="120" stroke="${p.grid ?? p.separator}" stroke-width="7"/>`).join("");
  return `
<defs><pattern id="${id}" width="4" height="4" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="1.6" height="4" fill="${HUD.bandHatch}"/></pattern></defs>
<rect width="200" height="120" fill="${p.bg}"/>
${stripes}
<rect width="46" height="120" fill="${p.surface}"/>
<line x1="46.5" y1="0" x2="46.5" y2="120" stroke="${p.separator}"/>
<polygon points="9,10 20,10 20,21 6,21 6,13" fill="${HUD.id}"/>
<rect x="11" y="13.5" width="4" height="4" fill="${p.accent}"/>
<rect x="4" y="30" width="38" height="10" fill="${HUD.select}"/>
<rect x="38" y="39" width="4" height="1" fill="${p.bg}"/>
<rect x="9" y="33.5" width="20" height="3" fill="${HUD.onSelect}"/>
<rect x="9" y="48" width="22" height="3" fill="${p.muted}" opacity="0.7"/>
<rect x="9" y="58" width="26" height="3" fill="${p.muted}" opacity="0.7"/>
<rect x="9" y="68" width="18" height="3" fill="${p.muted}" opacity="0.7"/>
<rect x="58" y="12" width="64" height="6" fill="${p.text}"/>
<polygon points="58,28 185,28 190,33 190,87 185,92 63,92 58,87" fill="${p.surface}" stroke="${HUD.frame}"/>
<rect x="58.5" y="28.5" width="54" height="12" fill="url(#${id})"/>
<polygon points="112.5,28.5 185,28.5 189.5,33 189.5,40.5 112.5,40.5" fill="${HUD.band}"/>
<path d="M112 28 H185 L190 33 V56" fill="none" stroke="${HUD.hatchInk}" stroke-dasharray="1.5 1.5"/>
<path d="M58 72 V87 L63 92 H74" fill="none" stroke="${HUD.frameBright}"/>
<rect x="63" y="31" width="7" height="7" fill="${HUD.id}"/>
<rect x="74" y="32.5" width="30" height="4" fill="${p.text}" opacity="0.9"/>
<rect x="68" y="53" width="104" height="3" fill="${p.muted}" opacity="0.6"/>
<rect x="68" y="62" width="86" height="3" fill="${p.muted}" opacity="0.6"/>
<rect x="68" y="71" width="94" height="3" fill="${p.muted}" opacity="0.6"/>
<rect x="58" y="99" width="46" height="13" fill="${p.accent}"/>
<rect x="66" y="104" width="24" height="3" fill="${p.bg}" opacity="0.85"/>
<rect x="99" y="111" width="5" height="1" fill="${p.bg}"/>`;
}

type Hud = typeof HUD;

function svg(body: string): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 120" width="200" height="120">${body}</svg>`;
}

const SOURCES = {
  // Light on the left, dark on the right: Standard follows the device or is pinned.
  standard: svg(
    `<defs><clipPath id="d"><polygon points="128,0 200,0 200,120 88,120"/></clipPath></defs>${standardScene(STANDARD_LIGHT)}<g clip-path="url(#d)">${standardScene(STANDARD_DARK)}</g>`,
  ),
  // Light on the left, dark on the right, like Standard.
  fui: svg(`${fuiScene(FUI_LIGHT, HUD_LIGHT, "hl")}<defs><clipPath id="fd"><polygon points="128,0 200,0 200,120 88,120"/></clipPath></defs><g clip-path="url(#fd)">${fuiScene(FUI, HUD, "hd")}</g>`),
} as const;

export type PreviewTheme = keyof typeof SOURCES;

/** `src` for an <img> showing the theme. */
export function themePreviewSrc(theme: PreviewTheme): string {
  return `data:image/svg+xml,${encodeURIComponent(SOURCES[theme])}`;
}
