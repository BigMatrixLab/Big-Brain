import type { ReactNode } from "react";
import { cx } from "../lib/cx";

export interface ChartReadout {
  label: string;
  value: ReactNode;
  /** Colours the figure: money in (success), money out or a loss (danger). */
  tone?: "success" | "danger" | "attention" | "neutral";
  /** Small text after the figure: "6 heads", "Nov so far". */
  note?: ReactNode;
}

/**
 * The big figures across the top of a chart card ("Came in", "Went out",
 * "Net"), split by hairlines. Looks: `.bb-readouts`.
 */
export function ChartReadouts({ items, className }: { items: readonly ChartReadout[]; className?: string }) {
  return (
    <dl className={cx("bb-readouts", className)} style={{ ["--n" as string]: items.length }}>
      {items.map((item) => (
        <div key={item.label} className={cx("bb-readouts__item", item.tone && item.tone !== "neutral" && `is-${item.tone}`)}>
          <dt>{item.label}</dt>
          <dd>
            <span className="bb-readouts__value">{item.value}</span>
            {item.note ? <small>{item.note}</small> : null}
          </dd>
        </div>
      ))}
    </dl>
  );
}
