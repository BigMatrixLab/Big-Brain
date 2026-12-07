import { useId, useMemo, useState, type CSSProperties, type ReactNode } from "react";
import { ChartDataTable, ChartFrame, ChartTooltip, useElementWidth, useRovingMarks, type ChartStatus } from "./chart-parts";
import { bands, fitLabel, linearScale } from "./chart-scale";
import { partColor } from "./tones";
import { PlusGrid } from "./plus-grid";
import { cx } from "../lib/cx";

export interface BarSeries {
  id: string;
  /** Legend and tooltip name, for example "Spent" or "Budget". */
  label: string;
}

/** One category. Use `value` for a single series, or `values` (one per series, in order) for grouped bars. */
export type BarDatum = { id: string; label: string } & ({ value: number; values?: never } | { values: readonly number[]; value?: never });

export interface BarChartProps {
  /** Title with units, for example "Spent by budget head, BDT thousands". */
  title: string;
  data: readonly BarDatum[];
  /** Series names for grouped bars. Leave out for a single series. At most two read well. */
  series?: readonly BarSeries[];
  /** Formats values in tooltips, the table and the summary, for example `formatTaka`. Default: plain number. */
  formatValue?: (value: number) => string;
  /** Short form written on the bars, for example thousands of taka. Defaults to `formatValue`. */
  formatBarLabel?: (value: number) => string;
  /** Sort categories by value, largest first. Turn off when categories have a natural order (months). Default true. */
  sortByValue?: boolean;
  /** Accessible summary. Defaults to every category with its value. */
  summary?: string;
  /** "category": each category gets its own palette colour (single series only). Default: one colour per series. */
  colorBy?: "series" | "category";
  /** Chart height in pixels, labels included. Default 170. */
  height?: number;
  status?: ChartStatus;
  /** Shown when there are no categories. */
  empty?: ReactNode;
  error?: ReactNode;
  className?: string;
}

const EXTRA_FILL: CSSProperties = { fill: "var(--text-muted)" };

function valuesOf(datum: BarDatum): readonly number[] {
  return datum.values ?? [datum.value ?? 0];
}

function barClass(index: number): string | undefined {
  return index === 0 ? "bar" : index === 1 ? "bar-2" : undefined;
}

/** Standard's widest bar, in pixels. */
const STANDARD_MAX_BAR = 24;

/** A bar with a 4px rounded data end and square feet on the baseline (Standard). */
export function roundedTopBar(x: number, y: number, width: number, height: number, radius = 4): string {
  if (height <= 0 || width <= 0) return "";
  const r = Math.min(radius, width / 2, height);
  const bottom = y + height;
  return `M${x},${bottom}V${y + r}A${r},${r} 0 0 1 ${x + r},${y}H${x + width - r}A${r},${r} 0 0 1 ${x + width},${y + r}V${bottom}Z`;
}

/**
 * BarChart. Spec: design/components/standard/BarChart.
 * Vertical rounded bars with the value above each bar and the category below.
 * Grouped when `series` has more than one entry. Fills its container's width.
 */
export function BarChart({
  title,
  data,
  series,
  formatValue = String,
  formatBarLabel,
  sortByValue = true,
  colorBy = "series",
  summary,
  height = 170,
  status = "ready",
  empty,
  error,
  className,
}: BarChartProps) {
  const [wrapRef, width] = useElementWidth<HTMLDivElement>(508);
  const [tableOpen, setTableOpen] = useState(false);
  const seriesList: readonly BarSeries[] = series && series.length > 0 ? series : [{ id: "value", label: "Value" }];
  const grouped = seriesList.length > 1;
  const barLabel = formatBarLabel ?? formatValue;
  const patternId = `bbbc${useId().replace(/:/g, "")}`;

  const categories = useMemo(() => {
    const list = data.map((d) => ({ id: d.id, label: d.label, values: valuesOf(d) }));
    if (!sortByValue) return list;
    const total = (values: readonly number[]) => values.reduce((sum, v) => sum + v, 0);
    return list.slice().sort((a, b) => total(b.values) - total(a.values));
  }, [data, sortByValue]);

  const flat = categories.flatMap((c, ci) => seriesList.map((s, si) => ({ category: c, ci, series: s, si, value: c.values[si] ?? 0 })));
  const marks = useRovingMarks(flat.length);
  const max = Math.max(0, ...flat.map((b) => b.value));

  const baseline = height - 20;
  const top = 30;
  const left = 20;
  const right = width - 8;
  const y = linearScale([0, max || 1], [baseline, top]);
  const slots = bands(categories.length, left, right);
  const bandWidth = slots[0]?.width ?? 0;
  const groupWidth = Math.min(bandWidth * (grouped ? 0.8 : 0.62), grouped ? 64 * seriesList.length : 72);
  const gap = grouped ? 4 : 0;
  const barWidth = Math.max(4, (groupWidth - gap * (seriesList.length - 1)) / seriesList.length);
  const maxChars = Math.max(3, Math.floor(bandWidth / 6.2));
  const slim = Math.min(barWidth, STANDARD_MAX_BAR);
  const pillWidth = (text: string) => Math.max(28, Math.round(text.length * 6.6 + 16));

  const describe = (b: (typeof flat)[number]) => `${b.category.label}${grouped ? `, ${b.series.label}` : ""}: ${formatValue(b.value)}`;
  const autoSummary = categories
    .map((c) => `${c.label} ${seriesList.map((s, si) => `${grouped ? `${s.label} ` : ""}${formatValue(c.values[si] ?? 0)}`).join(", ")}`)
    .join("; ");

  const legend = grouped ? (
    <span className="bb-legend">
      {seriesList.map((s, i) => (
        <span key={s.id}>
          <svg width="10" height="10" aria-hidden className="block">
            <rect width="10" height="10" rx="2" className={`${barClass(i) ?? ""} fui:[rx:0]`} style={i > 1 ? EXTRA_FILL : undefined} />
          </svg>
          {s.label}
        </span>
      ))}
    </span>
  ) : undefined;

  const activeBar = marks.active !== null ? flat[marks.active] : undefined;
  const xOf = (ci: number, si: number) => (slots[ci]?.center ?? 0) - groupWidth / 2 + si * (barWidth + gap);
  // Standard: slim bars, a group's bars side by side with a 4px gap, centred on the category.
  const stdGap = grouped ? 4 : 0;
  const stdGroup = seriesList.length * slim + (seriesList.length - 1) * stdGap;
  const stdX = (ci: number, si: number) => (slots[ci]?.center ?? 0) - stdGroup / 2 + si * (slim + stdGap);
  // Standard: when the values would run into each other, only the largest keeps its label;
  // the rest are in the hover capsule, the tooltip and the table.
  const widestLabel = Math.max(0, ...flat.map((b) => barLabel(b.value).length)) * 6.6;
  const cramped = widestLabel > (grouped ? slim + stdGap : bandWidth - 6);
  const quiet = (value: number) => cramped && value < max;

  return (
    <ChartFrame
      title={title}
      legend={legend}
      status={status}
      isEmpty={categories.length === 0}
      empty={empty}
      error={error}
      height={height}
      tableToggle={{ open: tableOpen, onToggle: () => setTableOpen((o) => !o) }}
      className={className}
    >
      <div ref={wrapRef} className="relative w-full">
        <svg
          width={width}
          height={height}
          viewBox={`0 0 ${width} ${height}`}
          role="group"
          aria-label={summary ?? autoSummary}
          className="block overflow-visible"
        >
          {/* FUI: bars are cut into segments by a gap pattern laid over them. */}
          <defs>
            <pattern id={patternId} width="4" height="5" patternUnits="userSpaceOnUse">
              <rect className="seg-gap" x="0" y="4" width="4" height="1" />
            </pattern>
          </defs>
          {/* As sparse as the line chart: four rows of squares over the plot. */}
          <PlusGrid id={`${patternId}-grid`} x={left} y={top} width={right - left} height={baseline - top} size={(baseline - top) / 4} />
          <line className="axis" x1={left} y1={baseline} x2={right} y2={baseline} aria-hidden />
          {flat.map((b, index) => {
            const x = xOf(b.ci, b.si);
            const barTop = y(b.value);
            const h = Math.max(0, baseline - barTop);
            const on = marks.active === index;
            const hue = colorBy === "category" && !grouped ? partColor(b.ci) : undefined;
            // The pointer area fills the bar's share of its category band, so moving along the chart goes from
            // bar to bar with no gap (the tooltip glides instead of closing and opening again).
            const band = slots[b.ci];
            const hitWidth = band ? band.width / seriesList.length : barWidth + gap;
            const hitX = band ? band.start + b.si * hitWidth : x - gap / 2;
            return (
              <g key={`${b.category.id}-${b.series.id}`} className={cx("bar-group", on && "is-on", marks.active !== null && !on && "is-dim")}>
                <rect aria-hidden className="bar-track" x={x} y={top} width={barWidth} height={Math.max(0, baseline - top)} />
                <rect
                  aria-hidden
                  className={`${barClass(b.si) ?? ""} fui:[rx:0] standard:hidden`}
                  x={x}
                  y={barTop}
                  width={barWidth}
                  height={h}
                  rx={Math.min(6, h / 2, barWidth / 2)}
                  style={{ ...(b.si > 1 ? EXTRA_FILL : {}), ...(hue ? { fill: hue } : {}) }}
                />
                {h > 0 && (
                  <>
                    <rect aria-hidden className="bar-seg" x={x} y={barTop} width={barWidth} height={h} fill={`url(#${patternId})`} />
                    <rect aria-hidden className={b.si === 0 ? "bar-cap" : "bar-cap bar-cap--2"} x={x} y={barTop} width={barWidth} height={Math.min(3, h)} style={hue ? { fill: hue, ["--bar-glow" as string]: hue } : undefined} />
                  </>
                )}
                {/* Standard: a slimmer bar with a rounded data end; grey for one series, ink when hovered or focused. */}
                <path
                  aria-hidden
                  className={cx("bar-shape fui:hidden", grouped ? `bar-shape--${Math.min(b.si, 2)}` : "bar-shape--single", on && "is-on", marks.active !== null && !on && "is-dim")}
                  d={roundedTopBar(stdX(b.ci, b.si), barTop, slim, h)}
                />
                <text
                  aria-hidden
                  x={x + barWidth / 2}
                  y={barTop - 6}
                  textAnchor="middle"
                  className={cx(grouped ? "standard:hidden" : "font-semibold", "bar-value", on && "is-on", quiet(b.value) && "is-quiet")}
                >
                  {barLabel(b.value)}
                </text>
                {grouped && (
                  // Standard: grouped values sit over the slim bars, which no longer fill the FUI slot.
                  <text aria-hidden x={stdX(b.ci, b.si) + slim / 2} y={barTop - 6} textAnchor="middle" className={cx("bar-value fui:hidden", on && "is-on", quiet(b.value) && "is-quiet")}>
                    {barLabel(b.value)}
                  </text>
                )}
                {on && (
                  // Standard: the hovered value in a dark capsule above the bar.
                  <g aria-hidden className="bar-pill fui:hidden">
                    <rect x={stdX(b.ci, b.si) + slim / 2 - pillWidth(barLabel(b.value)) / 2} y={barTop - 26} width={pillWidth(barLabel(b.value))} height={20} rx={10} />
                    <text x={stdX(b.ci, b.si) + slim / 2} y={barTop - 12} textAnchor="middle">
                      {barLabel(b.value)}
                    </text>
                  </g>
                )}
                {on && marks.focused && (
                  <rect
                    aria-hidden
                    x={x - 3}
                    y={top - 18}
                    width={barWidth + 6}
                    height={baseline - top + 21}
                    rx={4}
                    className="fui:[rx:0]"
                    style={{ fill: "none", stroke: "var(--accent-text)", strokeWidth: 1.5 }}
                  />
                )}
                <rect
                  {...marks.props(index)}
                  x={hitX}
                  y={top - 18}
                  width={hitWidth}
                  height={baseline - top + 18}
                  role="img"
                  aria-label={describe(b)}
                  className="bar-hit outline-none"
                  style={{ fill: "transparent" }}
                />
              </g>
            );
          })}
          {categories.map((c, ci) => (
            <text key={c.id} aria-hidden x={slots[ci]?.center} y={height - 4} textAnchor="middle" className="fui:uppercase">
              {fitLabel(c.label, maxChars)}
            </text>
          ))}
        </svg>
        {activeBar && (
          <ChartTooltip x={xOf(activeBar.ci, activeBar.si) + barWidth / 2} y={baseline + 4} containerWidth={width}>
            <span className="block font-semibold">{activeBar.category.label}</span>
            <span className="block">
              {grouped ? `${activeBar.series.label}: ` : ""}
              <span className="font-code tabular-nums">{formatValue(activeBar.value)}</span>
            </span>
          </ChartTooltip>
        )}
      </div>
      <ChartDataTable
        caption={title}
        rowHeader="Category"
        columns={seriesList.map((s) => ({ key: s.id, header: grouped ? s.label : "Value" }))}
        rows={categories.map((c) => ({ id: c.id, label: c.label, values: seriesList.map((_, si) => formatValue(c.values[si] ?? 0)) }))}
        visible={tableOpen}
      />
    </ChartFrame>
  );
}
