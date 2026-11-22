import type { CSSProperties, ReactNode } from "react";
import { cx } from "@big-brain/ui";

export interface LevelMeterProps {
  /** "Codes left", "Strength", "Email". */
  label: ReactNode;
  /** The figure: "8", "Strong". */
  value: ReactNode;
  /** Small words after the value: "of 10", "on". */
  unit?: ReactNode;
  /** Filled cells. */
  filled: number;
  /** All cells. */
  total: number;
  /** Colour of the filled cells and the side mark, a CSS colour or variable. */
  tone?: string;
  /** What the meter shows, for screen readers: "8 of 10 codes left". */
  meterLabel: string;
  className?: string;
  children?: ReactNode;
}

/**
 * A labelled figure over a row of cells, like a HUD level meter: recovery
 * codes left, password strength, channels on. Looks: `.bb-levelmeter`.
 */
export function LevelMeter({ label, value, unit, filled, total, tone, meterLabel, className, children }: LevelMeterProps) {
  return (
    <div className={cx("bb-levelmeter", className)} style={tone ? ({ "--tone": tone } as CSSProperties) : undefined}>
      <span className="bb-levelmeter__head">
        <span className="bb-levelmeter__label">{label}</span>
        <span className="bb-levelmeter__value">
          {value}
          {unit ? <small>{unit}</small> : null}
        </span>
      </span>
      <span className="bb-cells" role="img" aria-label={meterLabel}>
        {Array.from({ length: total }, (_, i) => (
          <i key={i} className={i < filled ? "is-on" : undefined} />
        ))}
      </span>
      {children}
    </div>
  );
}
