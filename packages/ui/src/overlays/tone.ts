import type { CSSProperties } from "react";
import type { LucideIcon } from "lucide-react";
import { CircleAlert, CircleCheck, Info, TriangleAlert } from "lucide-react";

/** Message tones. Info is the amber tip; attention is indigo (FUI: amber); danger is red. */
export type Tone = "info" | "success" | "attention" | "danger";

/** Accent tone for icon tiles in Panel and Modal heads. */
export type TileTone = "accent" | "success" | "attention" | "danger";

const TONE_VAR: Record<Tone, string> = {
  info: "var(--accent-text)",
  success: "var(--success)",
  attention: "var(--attention)",
  danger: "var(--danger)",
};

const TONE_DIM_VAR: Record<Tone, string> = {
  info: "var(--accent-soft)",
  success: "var(--success-soft)",
  attention: "var(--attention-soft)",
  danger: "var(--danger-soft)",
};

export const TONE_ICON: Record<Tone, LucideIcon> = {
  info: Info,
  success: CircleCheck,
  attention: TriangleAlert,
  danger: CircleAlert,
};

/** `--tone` and `--tone-dim`, which the theme CSS reads for Alert, Banner and Toast. */
export function toneStyle(tone: Tone, withDim = true): CSSProperties {
  const style: Record<string, string> = { "--tone": TONE_VAR[tone] };
  if (withDim) style["--tone-dim"] = TONE_DIM_VAR[tone];
  return style as CSSProperties;
}

/** `--tone` for a `bb-icon-tile`. */
export function tileStyle(tone: TileTone): CSSProperties {
  const value = tone === "accent" ? "var(--accent)" : TONE_VAR[tone];
  return { "--tone": value } as CSSProperties;
}
