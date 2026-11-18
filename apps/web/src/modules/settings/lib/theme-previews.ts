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

const FUI: Palette = {
  bg: "#040805",
  surface: "#08110c",
  separator: "#1b3626",
  text: "#ddf5e6",
  muted: "#8db59c",
  accent: "#39ff88",
  accentSoft: "rgba(57,255,136,0.12)",
  grid: "#10241a",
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

/** FUI: grid, chamfered panels, corner brackets, signal green. */
function fuiScene(p: Palette): string {
  const grid = Array.from({ length: 20 }, (_, i) => `<line x1="${i * 10}" y1="0" x2="${i * 10}" y2="120" stroke="${p.grid ?? p.separator}"/>`).join("") +
    Array.from({ length: 12 }, (_, i) => `<line x1="0" y1="${i * 10}" x2="200" y2="${i * 10}" stroke="${p.grid ?? p.separator}"/>`).join("");
  return `
<rect width="200" height="120" fill="${p.bg}"/>
${grid}
<rect width="46" height="120" fill="${p.surface}"/>
<line x1="46.5" y1="0" x2="46.5" y2="120" stroke="${p.separator}"/>
<polygon points="8,10 19,10 19,18 16,21 8,21" fill="none" stroke="${p.accent}"/>
<rect x="6" y="30" width="34" height="10" fill="${p.accentSoft}"/>
<rect x="6" y="30" width="2" height="10" fill="${p.accent}"/>
<rect x="12" y="33.5" width="20" height="3" fill="${p.accent}"/>
<rect x="12" y="48" width="22" height="3" fill="${p.muted}" opacity="0.7"/>
<rect x="12" y="58" width="26" height="3" fill="${p.muted}" opacity="0.7"/>
<rect x="12" y="68" width="18" height="3" fill="${p.muted}" opacity="0.7"/>
<rect x="58" y="12" width="64" height="6" fill="${p.text}"/>
<polygon points="58,28 182,28 190,36 190,88 66,88 58,80" fill="${p.surface}" stroke="${p.separator}"/>
<path d="M58 34 V28 H64 M184 88 H190 V82" fill="none" stroke="${p.accent}" stroke-width="1.5"/>
<rect x="68" y="40" width="64" height="4" fill="${p.text}" opacity="0.9"/>
<rect x="68" y="53" width="104" height="3" fill="${p.muted}" opacity="0.6"/>
<rect x="68" y="62" width="86" height="3" fill="${p.muted}" opacity="0.6"/>
<rect x="68" y="71" width="94" height="3" fill="${p.muted}" opacity="0.6"/>
<polygon points="58,97 100,97 106,103 106,111 64,111 58,105" fill="${p.accentSoft}" stroke="${p.accent}"/>`;
}

function svg(body: string): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 120" width="200" height="120">${body}</svg>`;
}

const SOURCES = {
  // Light on the left, dark on the right: Standard follows the device or is pinned.
  standard: svg(
    `<defs><clipPath id="d"><polygon points="128,0 200,0 200,120 88,120"/></clipPath></defs>${standardScene(STANDARD_LIGHT)}<g clip-path="url(#d)">${standardScene(STANDARD_DARK)}</g>`,
  ),
  fui: svg(fuiScene(FUI)),
} as const;

export type PreviewTheme = keyof typeof SOURCES;

/** `src` for an <img> showing the theme. */
export function themePreviewSrc(theme: PreviewTheme): string {
  return `data:image/svg+xml,${encodeURIComponent(SOURCES[theme])}`;
}
