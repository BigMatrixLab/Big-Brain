/*
 * Colours and fonts for printed documents. Documents are paper: they look the
 * same in every app theme and mode, so they do not use the app's tokens.
 * This is the only place in the codebase where document colours are written as
 * values. Entity brand colours live on each letterhead.
 */
export const PAPER = {
  paper: "#ffffff",
  ink: "#111318",
  body: "#2b2f36",
  muted: "#4a4f57",
  contact: "#3a3f47",
  faint: "#8a8f98",
  rule: "#e6e8eb",
  line: "#d5d8dc",
  cell: "#c9cdd2",
  box: "#9ea4ab",
  revoked: "#b42318",
  watermark: "rgba(17, 19, 24, 0.07)",
  watermarkRevoked: "rgba(180, 35, 24, 0.12)",
  /** Edit mode only: never printed. */
  edit: "#2563eb",
  editSoft: "rgba(37, 99, 235, 0.07)",
  error: "#c81e1e",
  errorSoft: "rgba(200, 30, 30, 0.08)",
} as const;

export const PAPER_FONT = {
  title: '"Inter Tight", "Inter", "Noto Sans Bengali", system-ui, sans-serif',
  body: '"Inter", "Noto Sans Bengali", system-ui, sans-serif',
  mono: '"JetBrains Mono", "Noto Sans Bengali", ui-monospace, monospace',
} as const;

/** Where the web app serves document assets (apps/web/public/documents). */
export const DOCUMENT_ASSETS = "/documents";
