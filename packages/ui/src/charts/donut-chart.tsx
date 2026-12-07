import { useState, type CSSProperties, type ReactNode } from "react";
import { cx } from "../lib/cx";
import { ChartDataTable, ChartFrame, useRovingMarks, type ChartStatus } from "./chart-parts";
import { MarkTooltip, TipBody, splitWidths, useMarkTip } from "./mark-tip";
import { RollingNumber } from "../display/rolling-number";
import { partColor, percentOf, type ChartTone } from "./tones";
import { ChartReadouts, type ChartReadout } from "./readouts";

export interface DonutDatum {
  id: string;
  label: string;
  /** Money in integer poisha, or a count. Zero or less is left out of the ring but stays in the legend. */
  value: number;
  /** A colour with a meaning (done, late, missing). Leave out for plain categories. */
  tone?: ChartTone;
}

export interface DonutChartProps {
  /** Title with units, for example "Spending by budget head, BDT". */
  title: string;
  data: readonly DonutDatum[];
  /** Formats values in the legend, the centre and the table. Default: plain number. */
  formatValue?: (value: number) => string;
  /** Word under the total in the centre: "spent", "projects". */
  centerLabel?: string;
  /** Accessible summary. Defaults to every part with its value and share. */
  summary?: string;
  /**
   * What the centre shows when nothing is hovered: the formatted total
   * (default, for short counts), or the largest part's share and name. Long
   * totals such as money read better as a readout above the ring.
   */
  center?: "total" | "largest";
  /** Big figures across the top of the chart. */
  readouts?: readonly ChartReadout[];
  /** Ring size in pixels. Default 168. */
  size?: number;
  status?: ChartStatus;
  /** Shown when every value is zero. */
  empty?: ReactNode;
  error?: ReactNode;
  className?: string;
}

/** Outer tick ring, every 6 degrees. FUI draws it; Standard hides it. */
const TICKS = Array.from({ length: 60 }, (_, i) => i * 6);
/** Gap between parts, in hundredths of the ring. */
const GAP = 0.8;

/**
 * DonutChart: how a total splits into parts. Hover or focus a part (Tab in,
 * then arrow keys) to show it in the centre; the legend lists every part with
 * its value and share, and "View as table" shows the numbers.
 */
export function DonutChart({
  title,
  data,
  formatValue = String,
  centerLabel = "total",
  center = "total",
  readouts,
  summary,
  size = 168,
  status = "ready",
  empty,
  error,
  className,
}: DonutChartProps) {
  const [tableOpen, setTableOpen] = useState(false);
  const total = data.reduce((sum, d) => sum + Math.max(0, d.value), 0);
  const parts = data.map((d, i) => ({ ...d, color: partColor(i, d.tone), share: percentOf(Math.max(0, d.value), total) }));
  const drawn = parts.filter((p) => p.value > 0);
  const marks = useRovingMarks(drawn.length);
  // Hover tooltip for every part: the ring's arcs (pointing at the arc's middle), Standard's share bar and the list.
  const tip = useMarkTip<string>();
  const tipPart = tip.active !== null ? parts.find((p) => p.id === tip.active) : undefined;
  const active = marks.active !== null ? drawn[marks.active] : undefined;
  const largest = drawn.reduce<(typeof drawn)[number] | undefined>((top, p) => (!top || p.value > top.value ? p : top), undefined);
  const shown = active ?? (center === "largest" ? largest : undefined);
  const centerText = shown ? `${shown.share}%` : formatValue(total);
  const centerWord = shown ? shown.label : centerLabel;
  // The centre is 92 units wide inside the ring; long text is squeezed to fit, never drawn over the ring.
  const fit = (text: string, perChar: number, max: number) => (text.length * perChar > max ? { textLength: max, lengthAdjust: "spacingAndGlyphs" as const } : {});

  let start = 0;
  const arcs = drawn.map((p) => {
    const length = (p.value / total) * 100;
    const arc = { part: p, start, length };
    start += length;
    return arc;
  });

  const autoSummary = parts.map((p) => `${p.label} ${formatValue(p.value)}, ${p.share}%`).join("; ");
  // Standard lists the parts largest first (decision D2.5, option B); FUI keeps the given order.
  const rank = new Map(
    parts
      .slice()
      .sort((a, b) => b.value - a.value)
      .map((p, i) => [p.id, i]),
  );
  // Standard colours plain parts by rank (ink for the largest, then the accent, then greys); toned parts keep their tone.
  const rankColor = (p: (typeof parts)[number]) => (p.tone ? p.color : partColor(rank.get(p.id) ?? 0));
  // Standard's share bar: the part under the pointer (bar, list or ring) widens, the rest dim and close up.
  const focusPart = tipPart ?? active;
  const ordered = drawn.slice().sort((a, b) => (rank.get(a.id) ?? 0) - (rank.get(b.id) ?? 0));
  const focusIndex = focusPart ? ordered.findIndex((p) => p.id === focusPart.id) : -1;
  const barWidths = splitWidths(
    ordered.map((p) => p.value),
    focusIndex >= 0 ? focusIndex : null,
  );

  const legend = (
    <ul className="bb-donut__legend m-0 list-none p-0">
      {parts.map((p) => (
        <li
          key={p.id}
          {...tip.bind(p.id)}
          className={cx("bb-donut__item", active && active.id !== p.id && "is-dim", p.value <= 0 && "is-zero")}
          style={{ "--part": p.color, "--part-rank": rankColor(p), "--share": `${p.share}%`, "--rank": rank.get(p.id) ?? 0 } as CSSProperties}
        >
          <span className="bb-donut__swatch" aria-hidden />
          <span className="bb-donut__name">{p.label}</span>
          <span className="bb-donut__value bb-money">{formatValue(p.value)}</span>
          <span className="bb-donut__share">{p.share}%</span>
        </li>
      ))}
    </ul>
  );

  return (
    <ChartFrame
      title={title}
      status={status}
      isEmpty={total <= 0}
      empty={empty}
      error={error}
      height={size}
      tableToggle={{ open: tableOpen, onToggle: () => setTableOpen((o) => !o) }}
      className={cx("bb-donut", className)}
    >
      {/* Standard: the total as a hero figure over one 100% bar, then the ranked list (no ring). */}
      <div className="bb-donut__lead fui:hidden">
        {/* The readout: the total, or the hovered part's value and share (its digits roll from one to the next). */}
        <span className="bb-figrow">
          <span className="bb-fig">
            <RollingNumber value={focusPart ? formatValue(focusPart.value) : formatValue(total)} />
            <small>{focusPart ? `${focusPart.label} · ${focusPart.share}%` : centerLabel}</small>
          </span>
        </span>
        <span className={cx("bb-sharebar bb-split", focusPart && "is-focus")} role="img" aria-label={summary ?? autoSummary}>
          {ordered.map((p, i) => (
            <i
              key={p.id}
              {...tip.bind(p.id)}
              className={cx(focusPart?.id === p.id && "is-on is-hover")}
              style={{ "--part": rankColor(p), width: `${barWidths[i] ?? 0}%` } as CSSProperties}
            />
          ))}
        </span>
      </div>
      {readouts && readouts.length > 0 ? <ChartReadouts items={readouts} /> : null}
      <div className="bb-donut__body">
        <svg
          width={size}
          height={size}
          viewBox="0 0 160 160"
          role="group"
          aria-label={summary ?? autoSummary}
          className="bb-donut__ring standard:hidden"
        >
          <g aria-hidden>
            {TICKS.map((deg) => (
              <line key={deg} className={cx("tick", deg % 90 === 0 && "major")} x1="80" y1="2" x2="80" y2={deg % 90 === 0 ? 9 : 6} transform={`rotate(${deg} 80 80)`} />
            ))}
            <circle className="track" cx="80" cy="80" r="62" />
            <circle className="inner" cx="80" cy="80" r="47" />
          </g>
          {arcs.map(({ part, start: from, length }, index) => {
            const on = marks.active === index;
            const roving = marks.props(index);
            // The tooltip points at the arc's middle (a dot drawn there), not at the whole ring.
            const mid = (target: SVGElement) => target.ownerSVGElement?.querySelector(`[data-mid="${index}"]`) ?? target;
            return (
              <circle
                key={part.id}
                {...roving}
                onMouseEnter={(event) => {
                  roving.onMouseEnter();
                  tip.show(part.id, mid(event.currentTarget));
                }}
                onMouseLeave={() => {
                  roving.onMouseLeave();
                  tip.hide();
                }}
                onFocus={(event) => {
                  roving.onFocus();
                  tip.show(part.id, mid(event.currentTarget));
                }}
                onBlur={() => {
                  roving.onBlur();
                  tip.hide();
                }}
                role="img"
                aria-label={`${part.label}: ${formatValue(part.value)}, ${part.share}%`}
                className={cx("seg outline-none", on && "is-on", marks.active !== null && !on && "is-dim")}
                cx="80"
                cy="80"
                r="62"
                pathLength={100}
                strokeDasharray={`${Math.max(0.01, length - (drawn.length > 1 ? GAP : 0))} 100`}
                strokeDashoffset={-from}
                transform="rotate(-90 80 80)"
                style={{ stroke: part.color }}
              />
            );
          })}
          <circle className="gaps" cx="80" cy="80" r="62" pathLength={100} transform="rotate(-90 80 80)" aria-hidden />
          {/* A point at the middle of each arc, for its tooltip to point at. */}
          {arcs.map(({ part, start: from, length }, index) => {
            const angle = ((from + length / 2) / 100) * Math.PI * 2 - Math.PI / 2;
            return <circle key={`mid-${part.id}`} data-mid={index} cx={80 + 62 * Math.cos(angle)} cy={80 + 62 * Math.sin(angle)} r="0.5" fill="none" aria-hidden />;
          })}
          <text className="bb-donut__total" x="80" y="84" textAnchor="middle" aria-hidden {...fit(centerText, 14, 84)}>
            {centerText}
          </text>
          <text className="bb-donut__unit fui:uppercase" x="80" y="102" textAnchor="middle" aria-hidden {...fit(centerWord, 7, 76)}>
            {centerWord}
          </text>
        </svg>
        {legend}
      </div>
      <ChartDataTable
        caption={title}
        rowHeader="Part"
        columns={[
          { key: "value", header: "Value" },
          { key: "share", header: "Share" },
        ]}
        rows={parts.map((p) => ({ id: p.id, label: p.label, values: [formatValue(p.value), `${p.share}%`] }))}
        visible={tableOpen}
      />
      {/* Only the ring (FUI) gets a tooltip: on Standard's share bar and the list, the figure above already reads out
          the hovered part, like a split bar chart, so a tooltip would cover the list for nothing. */}
      {tipPart && typeof SVGElement !== "undefined" && tip.anchor instanceof SVGElement ? (
        <MarkTooltip anchor={tip.anchor}>
          <TipBody title={tipPart.label} value={formatValue(tipPart.value)} note={`${tipPart.share}% of ${formatValue(total)}`} />
        </MarkTooltip>
      ) : null}
    </ChartFrame>
  );
}
