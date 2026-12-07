"use client";

import type { CSSProperties } from "react";
import { cx } from "../lib/cx";
import { RollingNumber } from "../display/rolling-number";
import { MarkTooltip, TipBody, useMarkTip } from "./mark-tip";
import { partColor, type ChartTone } from "./tones";

/** Plain numbers in tooltips unless the chart says how to write them. */
const plain = (n: number) => n.toLocaleString("en");

/*
 * Tiny charts for stat cards. Each is one image with a spoken summary
 * (`label`), so screen readers hear the numbers; the marks are decoration.
 * Colour is never the only cue: MiniSplit and MiniRanks print their counts.
 */

export interface MiniBar {
  id: string;
  /** Short label under the bar: "W42", "M". */
  label: string;
  value: number;
  /** The tooltip's words for this bar when its height is not a number to read ("Submitted"). */
  valueText?: string;
  tone?: ChartTone;
}

export interface MiniBarsProps {
  bars: readonly MiniBar[];
  /** Spoken summary: "Logged per week: W42 9 of 10, …". */
  label: string;
  /** Top of the scale. Default: the largest value (at least 1). */
  max?: number;
  /** Index of the bar to light (this week, today). */
  highlight?: number;
  /** "category": bars without a tone take the chart palette in order. */
  colorBy?: "tone" | "category";
  /** Writes a value in the hover tooltip, for example `formatTakaCompact`. Default: the plain number. */
  formatValue?: (value: number) => string;
  className?: string;
}

/** Column sparkline: one bar per period, the current one lit. Hover a bar for its period and value; the rest dim. */
export function MiniBars({ bars, label, max, highlight, colorBy = "tone", formatValue = plain, className }: MiniBarsProps) {
  const top = Math.max(1, max ?? Math.max(...bars.map((b) => b.value), 0));
  const tip = useMarkTip<string>();
  const tipBar = tip.active !== null ? bars.find((b) => b.id === tip.active) : undefined;
  return (
    <div className={cx("bb-mini bb-mini--bars", tipBar && "is-focus", className)} role="img" aria-label={label}>
      {tipBar ? (
        <MarkTooltip anchor={tip.anchor}>
          <TipBody
            title={tipBar.label}
            value={tipBar.valueText ?? formatValue(tipBar.value)}
            note={tipBar.valueText || max === 1 || top <= 0 ? undefined : `${Math.round((tipBar.value / top) * 100)}% of the highest`}
          />
        </MarkTooltip>
      ) : null}
      {bars.map((bar, i) => {
        const pct = Math.max(0, Math.min(100, (bar.value / top) * 100));
        return (
          <span
            key={bar.id}
            {...tip.bind(bar.id)}
            className={cx("bb-mini__col", i === highlight && "is-on", bar.value === 0 && "is-zero", tip.active === bar.id && "is-hover")}
            style={{ "--h": `${pct}%`, ...(bar.tone || colorBy === "category" ? { "--part": partColor(i, bar.tone) } : {}) } as CSSProperties}
            aria-hidden
          >
            <i />
            <b>{bar.label}</b>
          </span>
        );
      })}
    </div>
  );
}

export interface MiniPart {
  id: string;
  label: string;
  value: number;
  tone?: ChartTone;
}

export interface MiniSplitProps {
  parts: readonly MiniPart[];
  /** Spoken summary: "2 on track, 1 at risk, 1 behind". Defaults to the parts. */
  label?: string;
  /** Cells in the bar. Default 24. */
  cells?: number;
  /** Hide parts with no value from the legend. Default true. */
  hideEmpty?: boolean;
  /** Show the counts under the bar. Turn off when the card already says them. Default true. */
  legend?: boolean;
  /** Writes a value in the hover tooltip. Default: the plain number. */
  formatValue?: (value: number) => string;
  className?: string;
}

/** A segmented bar (the concept's bar graph) split by parts, with counts under it. Hover a part for its share. */
export function MiniSplit({ parts, label, cells = 24, hideEmpty = true, legend = true, formatValue = plain, className }: MiniSplitProps) {
  const tip = useMarkTip<string>();
  const total = parts.reduce((sum, p) => sum + Math.max(0, p.value), 0);
  // Whole cells per part, largest remainders first, so they always add up to `cells`.
  const exact = parts.map((p) => (total > 0 ? (Math.max(0, p.value) / total) * cells : 0));
  const counts = exact.map(Math.floor);
  let left = total > 0 ? cells - counts.reduce((a, b) => a + b, 0) : 0;
  exact
    .map((v, i) => ({ i, r: v - Math.floor(v) }))
    .sort((a, b) => b.r - a.r)
    .forEach(({ i }) => {
      if (left > 0 && (parts[i]?.value ?? 0) > 0) {
        counts[i] = (counts[i] ?? 0) + 1;
        left--;
      }
    });
  const colours = parts.map((p, i) => partColor(i, p.tone));
  // Each cell remembers its part, so hovering any cell of a part shows that part.
  const strip: Array<{ colour: string; part?: string }> = [];
  counts.forEach((n, i) => {
    for (let k = 0; k < n; k++) strip.push({ colour: colours[i] ?? "var(--chart-muted)", part: parts[i]?.id });
  });
  while (strip.length < cells) strip.push({ colour: "" });
  const spoken = label ?? parts.map((p) => `${p.value} ${p.label.toLowerCase()}`).join(", ");
  const shown = hideEmpty ? parts.filter((p) => p.value > 0) : parts;
  const tipPart = tip.active !== null ? parts.find((p) => p.id === tip.active) : undefined;

  return (
    <div className={cx("bb-mini bb-mini--split", className)} role="img" aria-label={spoken}>
      {tipPart ? (
        <MarkTooltip anchor={tip.anchor}>
          <TipBody title={tipPart.label} value={formatValue(tipPart.value)} note={total > 0 ? `${Math.round((Math.max(0, tipPart.value) / total) * 100)}% of ${formatValue(total)}` : undefined} />
        </MarkTooltip>
      ) : null}
      <span className={cx("bb-mini__cells bb-split", tipPart && "is-focus")} style={{ "--cells": cells } as CSSProperties} aria-hidden>
        {strip.map((cell, i) => (
          <i
            key={i}
            {...(cell.part ? tip.bind(cell.part) : {})}
            style={cell.colour ? ({ "--part": cell.colour } as CSSProperties) : undefined}
            className={cx(cell.colour && "is-on", cell.part && tip.active === cell.part && "is-hover")}
          />
        ))}
      </span>
      <span className="bb-mini__legend" aria-hidden hidden={!legend}>
        {shown.map((p) => (
          <span key={p.id} {...tip.bind(p.id)} style={{ "--part": colours[parts.indexOf(p)] } as CSSProperties}>
            <b><RollingNumber value={p.value} /></b> {p.label}
          </span>
        ))}
      </span>
    </div>
  );
}

export interface MiniRank {
  id: string;
  label: string;
  value: number;
  /** Colour of this row's bar; otherwise the list's tone. */
  tone?: ChartTone;
}

export interface MiniRanksProps {
  rows: readonly MiniRank[];
  /** Spoken summary. Defaults to the rows. */
  label?: string;
  /** Rows to show; the rest are counted as "+N more". Default 3. */
  limit?: number;
  tone?: ChartTone;
  /** Keep the rows in the order given (statuses, levels) instead of largest first. */
  keepOrder?: boolean;
  /** Top of the scale, for example the total so bars show shares. Default: the largest value. */
  max?: number;
  /** Show "+N more" under the rows. Turn off when the card already says how many. Default true. */
  showMore?: boolean;
  /** "category": rows without a tone take the chart palette in order. */
  colorBy?: "tone" | "category";
  /** Writes a value in the hover tooltip. Default: the plain number. */
  formatValue?: (value: number) => string;
  className?: string;
}

/** Cells in a rank bar (FUI). */
const RANK_CELLS = 6;

/** Top few items as short horizontal bars with their counts: "Scriptor ▮▮▮ 3". */
export function MiniRanks({ rows, label, limit = 3, tone = "danger", keepOrder = false, max: maxProp, showMore = true, colorBy = "tone", formatValue = plain, className }: MiniRanksProps) {
  const tip = useMarkTip<string>();
  const sorted = keepOrder ? rows.slice() : rows.slice().sort((a, b) => b.value - a.value || a.label.localeCompare(b.label));
  const top = sorted.slice(0, limit);
  const rest = sorted.length - top.length;
  const max = Math.max(1, maxProp ?? Math.max(...top.map((r) => r.value), 0));
  const spoken = label ?? sorted.map((r) => `${r.label} ${r.value}`).join(", ");
  const tipRow = tip.active !== null ? rows.find((r) => r.id === tip.active) : undefined;
  const rankTotal = rows.reduce((sum, r) => sum + Math.max(0, r.value), 0);
  return (
    <div className={cx("bb-mini bb-mini--ranks", tipRow && "is-focus", className)} role="img" aria-label={spoken} style={{ "--part": partColor(0, tone) } as CSSProperties}>
      {tipRow ? (
        <MarkTooltip anchor={tip.anchor}>
          <TipBody title={tipRow.label} value={formatValue(tipRow.value)} note={rankTotal > 0 ? `${Math.round((Math.max(0, tipRow.value) / rankTotal) * 100)}% of ${formatValue(rankTotal)}` : undefined} />
        </MarkTooltip>
      ) : null}
      {top.map((r, i) => (
        <span key={r.id} {...tip.bind(r.id)} className={cx("bb-mini__rank", r.value === 0 && "is-zero", tip.active === r.id && "is-hover")} style={r.tone || colorBy === "category" ? ({ "--part": partColor(i, r.tone) } as CSSProperties) : undefined} aria-hidden>
          <span className="bb-mini__name">{r.label}</span>
          <span className="bb-mini__track">
            <i style={{ width: `${(r.value / max) * 100}%` }} />
          </span>
          {/* FUI draws whole slanted cells instead of the continuous bar (any value above 0 lights at least one). */}
          <span className="bb-mini__levels">
            {Array.from({ length: RANK_CELLS }, (_, k) => (
              <i key={k} className={k < (r.value > 0 ? Math.max(1, Math.round((r.value / max) * RANK_CELLS)) : 0) ? "is-on" : undefined} />
            ))}
          </span>
          <b><RollingNumber value={r.value} /></b>
        </span>
      ))}
      {showMore && rest > 0 ? (
        <span className="bb-mini__more" aria-hidden>
          +{rest} more
        </span>
      ) : null}
    </div>
  );
}
