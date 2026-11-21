import type { CSSProperties } from "react";
import { cx } from "../../lib/cx";
import type { BudgetHead } from "./fund-summary";
import { formatTakaExact } from "./records-format";

export interface FundOverviewProps {
  totalPoisha: number;
  spentPoisha: number;
  heads: BudgetHead[];
}

/** Whole-number percent of `total`, never NaN. */
function pct(part: number, total: number): number {
  return total > 0 ? Math.round((part / total) * 100) : 0;
}

/**
 * Standard's fund at a glance (D3.5): what is left as one big figure, one bar that
 * splits the fund by budget head with the free room last, and spent and used under it.
 * FUI keeps its three figure boxes, so this block is hidden there.
 */
export function FundOverview({ totalPoisha, spentPoisha, heads }: FundOverviewProps) {
  const left = totalPoisha - spentPoisha;
  const over = left < 0;
  // When the fund is overspent the bar is scaled to what was spent, so it still fits.
  const scale = Math.max(totalPoisha, spentPoisha);
  const segments = heads.filter((h) => h.spentPoisha > 0);
  const share = (poisha: number) => (scale > 0 ? (poisha / scale) * 100 : 0);
  const description = [
    ...segments.map(
      (h) => `${h.name} ${pct(h.spentPoisha, totalPoisha)} percent${h.spentPoisha > h.allocatedPoisha ? ", over budget" : ""}`,
    ),
    over ? `over by ${pct(-left, totalPoisha)} percent` : `${pct(left, totalPoisha)} percent left`,
  ].join(", ");

  return (
    <div className="bb-fund__overview fui:hidden">
      <div className="bb-fund__top">
        <span className={cx("bb-fund__left", over && "is-over")}>{formatTakaExact(Math.abs(left))}</span>
        <span className="bb-fund__sub">
          {over ? "over budget, of " : "left of "}
          {formatTakaExact(totalPoisha)}
        </span>
      </div>
      <div className="bb-fund__stack" role="img" aria-label={description}>
        {segments.map((h) => (
          <i
            key={h.id}
            className={cx(h.spentPoisha > h.allocatedPoisha && "is-over")}
            style={{ "--p": `${share(h.spentPoisha)}%` } as CSSProperties}
          />
        ))}
        {!over && <i className="is-left" />}
      </div>
      <div className="bb-fund__under">
        <span>
          Spent <b>{formatTakaExact(spentPoisha)}</b>
        </span>
        <span className={cx(over && "is-over")}>{pct(spentPoisha, totalPoisha)}% used</span>
      </div>
    </div>
  );
}
