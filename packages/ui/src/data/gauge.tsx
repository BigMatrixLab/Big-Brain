"use client";

import type { CSSProperties } from "react";
import { cx } from "../lib/cx";
import { MarkTooltip, TipBody, useMarkTip } from "../charts/mark-tip";

export type GaugeTone = "accent" | "success" | "attention" | "danger";

const TONE_VAR: Record<GaugeTone, string | undefined> = {
  accent: undefined,
  success: "var(--success)",
  attention: "var(--attention)",
  danger: "var(--danger)",
};

/** Ticks every 10 degrees, majors at the quarters. Standard hides them; FUI draws them. */
const TICKS = Array.from({ length: 36 }, (_, i) => i * 10);

/** Standard's tick ring: 60 ticks, filled up to the value, the last filled one in the accent. */
const RING_TICKS = 60;

export interface GaugeProps {
  /** Percentage, 0 to 100. Values above 100 fill the ring and still print the real number. */
  value: number;
  /** Says what 100% is: "Budget used", "Logs submitted". Shown under the ring. */
  label: string;
  /** Short word under the number inside the ring: "budget", "logs". */
  unit?: string;
  tone?: GaugeTone;
  className?: string;
}

/** A ring showing one percentage. Spec: design/components/standard/Gauge. */
export function Gauge({ value, label, unit, tone = "accent", className }: GaugeProps) {
  const shown = Math.round(Number.isFinite(value) ? value : 0);
  const fill = Math.min(100, Math.max(0, shown));
  const toneVar = TONE_VAR[tone];
  const filled = Math.round((fill / 100) * RING_TICKS);
  const tip = useMarkTip<"ring">();
  return (
    <figure
      className={cx("bb-gauge m-0", className)}
      style={toneVar ? ({ "--tone": toneVar } as CSSProperties) : undefined}
    >
      {tip.active ? (
        <MarkTooltip anchor={tip.anchor}>
          <TipBody title={label} value={`${shown}%`} note={unit ? `of ${unit}` : undefined} />
        </MarkTooltip>
      ) : null}
      <svg width="160" height="160" viewBox="0 0 160 160" role="img" aria-label={`${label} ${shown} percent`} {...tip.bind("ring")}>
        {TICKS.map((deg) => (
          <line
            key={deg}
            className={cx("tick", deg % 90 === 0 && "major")}
            x1="80"
            y1="3"
            x2="80"
            y2={deg % 90 === 0 ? 11 : 8}
            transform={`rotate(${deg} 80 80)`}
          />
        ))}
        <path className="sweep bb-ambient" d="M80 80 L80 22 A58 58 0 0 1 130 51 Z" />
        <circle className="inner" cx="80" cy="80" r="52" />
        <circle className="track" cx="80" cy="80" r="64" />
        {fill > 0 && (
          <circle
            className="value"
            cx="80"
            cy="80"
            r="64"
            pathLength={100}
            strokeDasharray={`${fill} 100`}
            transform="rotate(-90 80 80)"
          />
        )}
        {/* Standard: a ring of ticks (D2.6); FUI never shows it. */}
        <g className="bb-gauge__ring fui:hidden" aria-hidden>
          {Array.from({ length: RING_TICKS }, (_, i) => {
            const on = filled > 0 && i < filled;
            return (
              <line
                key={i}
                className={cx(on && "is-on", on && i === filled - 1 && "is-end")}
                x1="80"
                y1="8"
                x2="80"
                y2={i % 5 === 0 ? 21 : 19}
                transform={`rotate(${i * 6} 80 80)`}
              />
            );
          })}
        </g>
        {/* FUI: cuts the ring into 40 segments. */}
        <circle className="gaps" cx="80" cy="80" r="64" pathLength={100} transform="rotate(-90 80 80)" />
        <text className="bb-gauge__value" x="80" y={unit ? 84 : 89} textAnchor="middle">
          {shown}%
        </text>
        {unit && (
          <text className="bb-gauge__unit fui:uppercase" x="80" y="104" textAnchor="middle">
            {unit}
          </text>
        )}
      </svg>
      <figcaption className="bb-label fui:uppercase">{label}</figcaption>
    </figure>
  );
}
