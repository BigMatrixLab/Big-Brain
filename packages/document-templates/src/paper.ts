/*
 * Colours and fonts for printed documents. Documents are paper: they look the
 * same in every app theme and mode, so they do not use the app's tokens.
 * This is the only place in the codebase where document colours are written
 * as values. Replace them with the entities' brand colours when the letterheads
 * are designed (HANDOFF.md, "Still open").
 */
export const PAPER = {
  paper: "#ffffff",
  ink: "#1d1d1f",
  muted: "#5f5f66",
  rule: "#d9d9de",
  tint: "#f6f6f8",
  /** Big-Matrix Ops amber, the placeholder brand colour until the brand files arrive. */
  brand: "#f5a524",
  /** Amber dark enough for text and thin lines on white. */
  brandText: "#b45309",
  revoked: "#b42318",
  watermark: "rgba(29, 29, 31, 0.07)",
  watermarkRevoked: "rgba(180, 35, 24, 0.12)",
} as const;

export const PAPER_FONT = {
  body: '"Inter", "Noto Sans Bengali", system-ui, sans-serif',
  mono: '"JetBrains Mono", "Noto Sans Bengali", ui-monospace, monospace',
} as const;
