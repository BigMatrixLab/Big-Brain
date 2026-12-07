"use client";

import type { CSSProperties, ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import { ArrowUpRight, Minus, TrendingDown, TrendingUp } from "lucide-react";
import { MarkTooltip, TipBody, useMarkTip } from "../charts/mark-tip";
import { cardCodeStyle } from "../lib/card-code";
import { cx } from "../lib/cx";
import { Skeleton } from "../display/loader";
import { RollingNumber, rollDigits } from "../display/rolling-number";

export type StatTone = "accent" | "success" | "attention" | "danger" | "muted";

const TONE_VAR: Record<StatTone, string> = {
  accent: "var(--accent)",
  success: "var(--success)",
  attention: "var(--attention)",
  danger: "var(--danger)",
  muted: "var(--text-muted)",
};

export type TrendDirection = "up" | "down" | "flat";

/**
 * Whether the change is good news. Green up is good only when up is good:
 * for spending, an increase is "attention" or "neutral", never "good".
 */
export type TrendSentiment = "good" | "bad" | "attention" | "neutral";

export interface StatTrend {
  direction: TrendDirection;
  /** The size of the change: "12%", "2". */
  value: ReactNode;
  sentiment?: TrendSentiment;
}

const TREND_ICON: Record<TrendDirection, LucideIcon> = { up: TrendingUp, down: TrendingDown, flat: Minus };
const TREND_WORD: Record<TrendDirection, string> = { up: "up", down: "down", flat: "no change" };
// FUI colours the whole trend; Standard colours only its icon (charts.css), so the text colours are FUI-only.
const TREND_CLASS: Record<TrendSentiment, string> = {
  good: "bb-trend--up",
  bad: "bb-trend--down",
  attention: "bb-trend--attention fui:text-attention",
  neutral: "bb-trend--neutral fui:text-text-muted",
};

/** Points for the Standard sparkline: x from 0 to 100, y from 0 (top) to 40 (bottom). */
export function sparkPoints(values: readonly number[]): Array<[number, number]> {
  if (values.length === 0) return [];
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || 1;
  const step = values.length > 1 ? 100 / (values.length - 1) : 0;
  return values.map((v, i) => [Math.round(i * step * 100) / 100, Math.round((36 - ((v - min) / span) * 30) * 100) / 100]);
}

/** Standard: a sparkline whose wash runs to the card's edges. Decoration; the figure carries the number. */
function Spark({ values }: { values: readonly number[] }) {
  const points = sparkPoints(values);
  if (points.length < 2) return null;
  const line = points.map(([x, y]) => `${x},${y}`).join(" ");
  return (
    <svg className="bb-stat__spark fui:hidden" viewBox="0 0 100 40" preserveAspectRatio="none" aria-hidden>
      <polygon className="bb-stat__wash" points={`0,40 ${line} 100,40`} />
      <polyline className="bb-stat__line" points={line} vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

export interface StatCardProps {
  /** What the number is: "Logs this week". */
  label: string;
  /** The headline figure, already formatted ("12", formatTakaCompact(...)). */
  value: ReactNode;
  /** Total after the figure, shown smaller: "/ 15". */
  of?: ReactNode;
  icon?: LucideIcon;
  /** Tint of the icon tile. */
  tone?: StatTone;
  /** Change since the baseline. Always pair it with `comparison`. */
  trend?: StatTrend;
  /** The baseline in words: "vs October", "more than last week". A trend without a baseline is noise. */
  comparison?: ReactNode;
  /** Replaces the trend row, for example a StatusTag "2 overdue". */
  footer?: ReactNode;
  /** Optional mini progress bar, 0 to 100. */
  progress?: number;
  /** Standard only: the same bar for a share of a whole (spent of the award, logs of the team), 0 to 100. FUI does not draw it. */
  meter?: number;
  /** A tiny chart under the figure (MiniBars, MiniSplit, MiniRanks). Sits at the bottom, so cards in a row line up. */
  chart?: ReactNode;
  /** Standard only: recent values drawn as a sparkline wash along the card's bottom edge. Oldest first. */
  spark?: readonly number[];
  /** Money and other figures that should line up: tabular digits. */
  tabular?: boolean;
  /** The whole card links to the detail page. */
  href?: string;
  /** Names the link for screen readers: "12 overdue cards, open the list". Without it the card's text names the link. */
  linkLabel?: string;
  loading?: boolean;
  className?: string;
}

/** One headline number with its icon, label, trend and comparison. Spec: design/components/standard/StatCard. */
export function StatCard({
  label,
  value,
  of,
  icon: Icon,
  tone = "accent",
  trend,
  comparison,
  footer,
  progress,
  meter,
  chart,
  spark,
  tabular,
  href,
  linkLabel,
  loading,
  className,
}: StatCardProps) {
  const tip = useMarkTip<"bar">();
  const bar = typeof progress === "number" ? progress : meter;
  const barPct = typeof bar === "number" && Number.isFinite(bar) ? Math.min(100, Math.max(0, bar)) : undefined;
  const codeStyle = cardCodeStyle(label);
  const rootClass = cx(
    "bb-stat bb-cut min-w-0",
    href && "text-inherit no-underline focus-visible:shadow-focus",
    className,
  );

  if (loading) {
    return (
      <div className={rootClass} style={codeStyle} aria-busy="true" role="status">
        <span className="bb-sr">Loading {label}</span>
        <div className="bb-stat__head flex items-center gap-2.5" aria-hidden>
          {Icon && <Skeleton shape="tile" width={24} />}
          <Skeleton width="55%" />
        </div>
        <Skeleton width="45%" height={34} className="my-[3px]" />
        <Skeleton width="65%" height={10} />
      </div>
    );
  }

  const TrendIcon = trend ? TREND_ICON[trend.direction] : undefined;
  // Something to act on (a red figure above zero, or a card marked as an alert) gets the hazard tape on its left edge.
  const attention = (tone === "danger" && value !== 0 && value !== "0" && value !== "") || Boolean(className?.includes("bb-stat--alert"));
  const body = (
    <>
      {attention ? <span className="bb-tape" aria-hidden /> : null}
      <div className="bb-stat__head flex items-center gap-2.5">
        {Icon && (
          <span
            className="bb-icon-tile bb-icon-tile--sm"
            style={{ "--tone": TONE_VAR[tone] } as CSSProperties}
            aria-hidden
          >
            <Icon className="bb-ico" aria-hidden />
          </span>
        )}
        <span className="bb-label fui:uppercase">{label}</span>
        {href ? (
          <span className="bb-stat__go fui:hidden" aria-hidden>
            <ArrowUpRight className="bb-ico" aria-hidden />
          </span>
        ) : null}
      </div>
      <span className={cx("bb-stat__value", tabular && "tabular-nums")}>
        {/* Plain figures roll to their new value when it changes; anything richer shows as given. */}
        {typeof value === "string" || typeof value === "number" ? <RollingNumber value={value} id={`stat:${label}`} /> : rollDigits(value)}
        {of && <span className="bb-muted text-[20px] font-medium"> {rollDigits(of)}</span>}
      </span>
      {footer ? (
        <span className="bb-stat__foot flex flex-wrap items-center gap-1.5">{rollDigits(footer)}</span>
      ) : trend || comparison ? (
        <span className="bb-stat__foot flex flex-wrap items-center gap-1.5">
          {trend && TrendIcon && (
            <span className={cx("bb-trend inline-flex items-center gap-[3px]", TREND_CLASS[trend.sentiment ?? "neutral"])}>
              <TrendIcon className="bb-ico" aria-hidden />
              <span className="bb-sr">{TREND_WORD[trend.direction]} </span>
              {rollDigits(trend.value)}
            </span>
          )}
          {rollDigits(comparison)}
        </span>
      ) : null}
      {barPct !== undefined && tip.active ? (
        <MarkTooltip anchor={tip.anchor}>
          <TipBody title={label} value={`${Math.round(barPct)}%`} note={typeof value === "string" || typeof value === "number" ? String(value) : undefined} />
        </MarkTooltip>
      ) : null}
      {barPct !== undefined && (
        <div
          {...tip.bind("bar")}
          // A meter-only bar is Standard's; FUI keeps the cards it had.
          className={cx("bb-progress", typeof progress !== "number" && "fui:hidden")}
          // Standard lights the ticks in the card's tone (v4/charts.css); FUI does not read --bar-tone.
          style={{ "--bar-tone": TONE_VAR[tone] } as CSSProperties}
          role="progressbar"
          aria-label={label}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(barPct)}
        >
          <span style={{ width: `${barPct}%`, "--pct": `${barPct}%` } as CSSProperties} />
        </div>
      )}
      {chart ? <div className="bb-stat__chart">{rollDigits(chart)}</div> : null}
      {spark ? <Spark values={spark} /> : null}
    </>
  );

  return href ? (
    <a href={href} className={rootClass} style={codeStyle} aria-label={linkLabel}>
      {body}
    </a>
  ) : (
    <div className={rootClass} style={codeStyle}>
      {body}
    </div>
  );
}
