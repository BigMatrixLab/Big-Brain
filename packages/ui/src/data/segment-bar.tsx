"use client";

import type { CSSProperties } from "react";
import type { LucideIcon } from "lucide-react";
import { CircleAlert, TriangleAlert } from "lucide-react";
import { formatTaka } from "@big-brain/shared";
import { cx } from "../lib/cx";
import { MarkTooltip, TipBody, useMarkTip } from "../charts/mark-tip";
import { StatusTag } from "../display/status-tag";
import { RollingNumber } from "../display/rolling-number";

/** Share of the total at which the bar turns to the attention colour and says "Near limit". */
export const SEGMENT_BAR_WARN_AT = 90;

export interface SegmentBarProps {
  /** What is measured: "Equipment", "Travel". */
  label: string;
  /** Amount used. Integer poisha when `money` is set. */
  used: number;
  /** The limit. Integer poisha when `money` is set. */
  total: number;
  /** Formats `used` and `total` as taka ("৳3,20,000") from integer poisha. */
  money?: boolean;
  /** Custom formatter for counts ("12 logs"). Ignored when `money` is set. */
  formatValue?: (value: number) => string;
  icon?: LucideIcon;
  /** Number of segments drawn. */
  segments?: number;
  /**
   * Standard only: where spending should be by now, 0 to 100 (for example the share of the
   * year gone). Draws a pace line on the bar. Leave out when there is no pace.
   */
  pace?: number;
  className?: string;
}

/** Percent of the total used, rounded. Over the limit returns more than 100. */
export function percentUsed(used: number, total: number): number {
  if (total <= 0) return used > 0 ? 100 : 0;
  return Math.round((used / total) * 100);
}

/** A rounded bar for budget heads, quotas and completion, with both numbers in words. Spec: design/components/standard/SegmentBar. */
export function SegmentBar({ label, used, total, money, formatValue, icon: Icon, segments = 20, pace, className }: SegmentBarProps) {
  const format = money ? (n: number) => formatTaka(n, { decimals: false }) : (formatValue ?? ((n: number) => String(n)));
  const pct = percentUsed(used, total);
  const over = used > total;
  const near = !over && pct >= SEGMENT_BAR_WARN_AT;
  const overBy = over ? Math.max(1, percentUsed(used - total, total)) : 0;
  const on = over ? segments : Math.round((Math.min(pct, 100) / 100) * segments);
  const tone = over ? "var(--danger)" : near ? "var(--attention)" : undefined;
  const usedText = format(used);
  const totalText = format(total);
  const valueText = over
    ? `${usedText} of ${totalText}, ${overBy}% over`
    : `${usedText} of ${totalText}, ${pct}% used`;
  const tip = useMarkTip<"bar">();

  return (
    <div className={cx("bb-meter min-w-0", className)}>
      <div className="bb-meter__row flex-wrap">
        <span className="flex min-w-0 items-center gap-2">
          {Icon && (
            <span
              className="bb-icon-tile bb-icon-tile--sm"
              style={{ "--tone": "var(--text-muted)" } as CSSProperties}
              aria-hidden
            >
              <Icon className="bb-ico" aria-hidden />
            </span>
          )}
          {label}
          {over && (
            <StatusTag tone="red" icon={CircleAlert}>
              {overBy}% over
            </StatusTag>
          )}
          {near && (
            <StatusTag tone="amber" icon={TriangleAlert}>
              Near limit
            </StatusTag>
          )}
        </span>
        <span className="flex items-center gap-2">
          <span className="bb-money">
            <RollingNumber value={usedText} /> <span className="bb-muted">of <RollingNumber value={totalText} /></span>
          </span>
          {/* The share used; the meter already says it to screen readers. */}
          <span className={cx("bb-meter__pct", over ? "is-over" : near && "is-near")} aria-hidden>
            <RollingNumber value={`${pct}%`} />
          </span>
        </span>
      </div>
      {tip.active ? (
        <MarkTooltip anchor={tip.anchor}>
          <TipBody
            title={label}
            value={`${usedText} of ${totalText}`}
            note={over ? `${overBy}% over the limit` : `${pct}% used, ${format(Math.max(0, total - used))} left`}
          />
        </MarkTooltip>
      ) : null}
      <div
        className="bb-segbar"
        {...tip.bind("bar")}
        style={{ "--segs": segments, ...(tone ? { "--tone": tone } : {}) } as CSSProperties}
        role="meter"
        aria-label={`${label} used`}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.min(pct, 100)}
        aria-valuetext={valueText}
      >
        {Array.from({ length: segments }, (_, i) => (
          <i key={i} className={i < on ? "on" : undefined} />
        ))}
        {/* Standard: one continuous bar (D2.7); over the limit, the part past it is hatched. */}
        <b className="bb-meter__fill fui:hidden" style={{ width: over ? `${(total / used) * 100}%` : `${Math.min(pct, 100)}%` }} aria-hidden />
        {over ? <s className="bb-meter__over fui:hidden" style={{ width: `${100 - (total / used) * 100}%` }} aria-hidden /> : null}
        {typeof pace === "number" ? (
          <em className="bb-meter__pace fui:hidden" style={{ left: `${Math.min(100, Math.max(0, pace))}%` }} aria-hidden />
        ) : null}
      </div>
      <div className="bb-ticks" aria-hidden>
        {Array.from({ length: 10 }, (_, i) => (
          <span key={i} />
        ))}
      </div>
    </div>
  );
}
