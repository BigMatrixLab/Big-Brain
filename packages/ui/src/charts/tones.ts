/** Colours for chart parts. A tone carries a meaning; parts without one take the chart palette in order. */
export type ChartTone = "accent" | "success" | "attention" | "danger" | "muted";

const TONE: Record<ChartTone, string> = {
  // A theme can set --chart-<tone> for calmer chart shades; otherwise the status token is used.
  accent: "var(--chart-accent, var(--accent))",
  success: "var(--chart-success, var(--success))",
  attention: "var(--chart-attention, var(--attention))",
  danger: "var(--chart-danger, var(--danger))",
  muted: "var(--chart-muted)",
};

/** CSS colour for part `index`: its tone, or the theme's chart palette (--chart-1 ... --chart-6). */
export function partColor(index: number, tone?: ChartTone): string {
  return tone ? TONE[tone] : `var(--chart-${(index % 6) + 1})`;
}

/** Whole-number percent of `total`, never NaN. */
export function percentOf(value: number, total: number): number {
  return total > 0 ? Math.round((value / total) * 100) : 0;
}
