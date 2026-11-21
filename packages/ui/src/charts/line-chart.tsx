import { useId, useState, type CSSProperties, type ReactNode } from "react";
import {
  ChartDataTable,
  ChartFrame,
  ChartHero,
  ChartTooltip,
  useElementWidth,
  useRovingMarks,
  type ChartHeadline,
  type ChartStatus,
} from "./chart-parts";
import { labelInterval, linearScale, niceTicks, pointPositions, segments } from "./chart-scale";

export interface LineSeries {
  id: string;
  /** Legend and tooltip name, for example "Actual" or "Plan". */
  label: string;
  /** One value per x label; null leaves a gap. Money is integer poisha. */
  values: readonly (number | null)[];
}

export interface LineChartProps {
  /** Title with units, for example "Monthly spending, BDT thousands". */
  title: string;
  /** X axis labels, for example months: "Jun", "Jul". */
  labels: readonly string[];
  /** Longer labels for tooltips and the table, for example "June 2026". Defaults to `labels`. */
  fullLabels?: readonly string[];
  /**
   * Series in draw order. The first is the solid amber line with points; the
   * second is the dashed plan line. More series get other token colours and dashes.
   */
  series: readonly LineSeries[];
  /** Sentence that summarises the trend; it is the chart's accessible name. */
  summary: string;
  /** Formats values in tooltips and the table, for example `formatTaka`. Default: plain number. */
  formatValue?: (value: number) => string;
  /** Formats axis ticks, for example poisha to thousands of taka. Defaults to `formatValue`. */
  formatTick?: (value: number) => string;
  /** Emphasise the last point (the current month). Default true. */
  highlightLast?: boolean;
  /** Chart height in pixels, axis labels included. Default 170. */
  height?: number;
  /** Standard only: the headline value above the plot, for example this month's spending. */
  headline?: ChartHeadline;
  status?: ChartStatus;
  /** Shown when every value is missing. */
  empty?: ReactNode;
  error?: ReactNode;
  className?: string;
}

const EXTRA_STYLES: CSSProperties[] = [
  { fill: "none", stroke: "var(--success)", strokeWidth: 2, strokeDasharray: "1 4", strokeLinecap: "round" },
  { fill: "none", stroke: "var(--danger)", strokeWidth: 2, strokeDasharray: "8 4" },
];

function seriesClass(index: number): string | undefined {
  return index === 0 ? "series" : index === 1 ? "series-2" : undefined;
}

function LegendSample({ index }: { index: number }) {
  const style: CSSProperties =
    index === 0
      ? { stroke: "var(--accent-text)", strokeWidth: 2.5 }
      : index === 1
        ? { stroke: "var(--text-muted)", strokeWidth: 1.5, strokeDasharray: "4 3" }
        : (EXTRA_STYLES[(index - 2) % EXTRA_STYLES.length] ?? {});
  return (
    <svg width="18" height="6" aria-hidden>
      {/* The class lets Standard recolour the sample (ink first); the inline style is FUI's. */}
      <line x1="0" y1="3" x2="18" y2="3" className={`bb-legend__line bb-legend__line--${Math.min(index, 2)}`} style={style} />
    </svg>
  );
}

/**
 * LineChart. Spec: design/components/standard/LineChart.
 * Hand-written SVG that fills its container's width. Hover or focus a month
 * (Tab, then arrow keys) for a tooltip; "View as table" shows the numbers.
 */
export function LineChart({
  title,
  labels,
  fullLabels,
  series,
  summary,
  formatValue = String,
  formatTick,
  highlightLast = true,
  height = 170,
  headline,
  status = "ready",
  empty,
  error,
  className,
}: LineChartProps) {
  const [wrapRef, width] = useElementWidth<HTMLDivElement>(548);
  const [tableOpen, setTableOpen] = useState(false);
  const count = labels.length;
  const marks = useRovingMarks(count);
  const tick = formatTick ?? formatValue;
  const gradientId = `bblc${useId().replace(/:/g, "")}`;

  const all = series.flatMap((s) => s.values.filter((v): v is number => v !== null));
  const isEmpty = count === 0 || all.length === 0;
  const ticks = niceTicks(Math.min(0, ...all), Math.max(0, ...all));
  const tickLabels = ticks.map(tick);
  const longest = Math.max(...tickLabels.map((t) => t.length));

  const plotTop = 20;
  const plotBottom = height - 20;
  const left = Math.max(28, Math.round(longest * 6.2 + 14));
  const right = width - 8;
  const y = linearScale([ticks[0] ?? 0, ticks[ticks.length - 1] ?? 1], [plotBottom, plotTop]);
  const xs = pointPositions(count, left, right, 20);
  const every = labelInterval(count, right - left, 34);
  const step = count > 1 ? (xs[1] ?? 0) - (xs[0] ?? 0) : right - left;
  const nameOf = (i: number) => fullLabels?.[i] ?? labels[i] ?? "";

  const describe = (i: number) =>
    `${nameOf(i)}: ${series.map((s) => `${s.label} ${s.values[i] == null ? "no data" : formatValue(s.values[i] as number)}`).join(", ")}`;

  const legend =
    series.length > 1 ? (
      <span className="bb-legend">
        {series.map((s, i) => (
          <span key={s.id}>
            <LegendSample index={i} />
            {s.label}
          </span>
        ))}
      </span>
    ) : undefined;

  const active = marks.active;
  const activeX = active !== null ? xs[active] : undefined;
  const primary = series[0];
  const activeValue = active !== null ? primary?.values[active] : undefined;
  // The area under the first series (FUI only), one polygon per unbroken run.
  const areaRuns = primary
    ? segments(primary.values.map((v, i) => (v === null ? null : { x: xs[i] ?? 0, y: y(v) })))
    : [];
  const lastIndex = primary ? primary.values.reduce<number>((at, v, i) => (v === null ? at : i), -1) : -1;
  const lastValue = lastIndex >= 0 ? primary?.values[lastIndex] : null;

  return (
    <ChartFrame
      title={title}
      legend={legend}
      status={status}
      isEmpty={isEmpty}
      empty={empty}
      error={error}
      height={height}
      tableToggle={{ open: tableOpen, onToggle: () => setTableOpen((o) => !o) }}
      hero={headline ? <ChartHero headline={headline} /> : undefined}
      className={className}
    >
      <div ref={wrapRef} className="relative w-full">
        {/* FUI: a fine grid and scan behind the plot. */}
        <span className="bb-chart__plot" aria-hidden style={{ left, top: plotTop - 10, width: Math.max(0, right - left), height: plotBottom - plotTop + 10 }} />
        <svg
          width={width}
          height={height}
          viewBox={`0 0 ${width} ${height}`}
          role="group"
          aria-label={summary}
          className="relative block overflow-visible"
        >
          <defs>
            <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" className="area-top" />
              <stop offset="1" className="area-bottom" />
            </linearGradient>
          </defs>
          <g aria-hidden>
            {xs.map((x, i) => (
              <line key={`v${i}`} className="vgrid" x1={x} y1={plotTop - 10} x2={x} y2={plotBottom} />
            ))}
            {areaRuns.map((run, r) =>
              run.length > 1 ? (
                <polygon
                  key={`area-${r}`}
                  className="area"
                  fill={`url(#${gradientId})`}
                  points={[...run.map((p) => `${p.x},${p.y}`), `${run[run.length - 1]?.x},${y(0)}`, `${run[0]?.x},${y(0)}`].join(" ")}
                />
              ) : null,
            )}
            {ticks.map((t) => (t === 0 ? null : <line key={t} className="gridline" x1={left} y1={y(t)} x2={right} y2={y(t)} />))}
            <line className="axis" x1={left} y1={y(0)} x2={right} y2={y(0)} />
            <line className="axis standard:hidden" x1={left} y1={plotTop - 10} x2={left} y2={plotBottom} />
            {ticks.map((t, i) => (
              <text key={t} x={left - 8} y={y(t) + 4} textAnchor="end">
                {tickLabels[i]}
              </text>
            ))}
            {labels.map((label, i) =>
              i % every === 0 || i === count - 1 ? (
                <text key={`${label}-${i}`} x={xs[i]} y={height - 4} textAnchor="middle" className="fui:uppercase">
                  {label}
                </text>
              ) : null,
            )}
            {activeX !== undefined && <line className="gridline crosshair" x1={activeX} y1={plotTop - 10} x2={activeX} y2={plotBottom} />}
            {series
              .map((s, index) => ({ s, index }))
              .reverse()
              .map(({ s, index }) =>
                segments(s.values.map((v, i) => (v === null ? null : `${xs[i]},${y(v)}`))).map((run, r) => (
                  <polyline
                    key={`${s.id}-${r}`}
                    className={seriesClass(index)}
                    style={index > 1 ? EXTRA_STYLES[(index - 2) % EXTRA_STYLES.length] : undefined}
                    points={run.join(" ")}
                  />
                )),
              )}
            {primary?.values.map((v, i) => {
              if (v === null) return null;
              const last = highlightLast && i === count - 1;
              const on = active === i;
              return (
                <circle
                  key={i}
                  className="point"
                  cx={xs[i]}
                  cy={y(v)}
                  r={on ? 5 : last ? 4.5 : 3.5}
                  style={last || on ? { fill: "var(--accent)" } : undefined}
                />
              );
            })}
            {highlightLast && lastValue != null && <circle className="pulse" cx={xs[lastIndex]} cy={y(lastValue)} r={4} />}
          </g>
          {xs.map((x, i) => {
            const focusRing = marks.focused && active === i;
            const x0 = Math.max(left, x - step / 2);
            const x1 = Math.min(right, x + step / 2);
            return (
              <g key={i}>
                {focusRing && (
                  <rect
                    x={x0 + 2}
                    y={plotTop - 14}
                    width={Math.max(x1 - x0 - 4, 1)}
                    height={plotBottom - plotTop + 18}
                    rx={4}
                    className="fui:[rx:0]"
                    style={{ fill: "none", stroke: "var(--accent-text)", strokeWidth: 1.5 }}
                    aria-hidden
                  />
                )}
                <rect
                  {...marks.props(i)}
                  x={x0}
                  y={plotTop - 14}
                  width={Math.max(x1 - x0, 1)}
                  height={plotBottom - plotTop + 18}
                  role="img"
                  aria-label={describe(i)}
                  className="cursor-default outline-none"
                  style={{ fill: "transparent" }}
                />
              </g>
            );
          })}
        </svg>
        {active !== null && activeX !== undefined && (
          <ChartTooltip x={activeX} y={(activeValue != null ? y(activeValue) : plotTop) + 12} containerWidth={width}>
            <span className="block font-semibold">{nameOf(active)}</span>
            {series.map((s) => (
              <span key={s.id} className="block">
                {s.label}:{" "}
                <span className="font-code tabular-nums">
                  {s.values[active] == null ? "no data" : formatValue(s.values[active] as number)}
                </span>
              </span>
            ))}
          </ChartTooltip>
        )}
      </div>
      <ChartDataTable
        caption={title}
        rowHeader="Period"
        columns={series.map((s) => ({ key: s.id, header: s.label }))}
        rows={labels.map((_, i) => ({
          id: String(i),
          label: nameOf(i),
          values: series.map((s) => (s.values[i] == null ? "No data" : formatValue(s.values[i] as number))),
        }))}
        visible={tableOpen}
      />
    </ChartFrame>
  );
}
