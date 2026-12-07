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
import { linearScale, niceTicks, pointPositions, segments, smoothPath } from "./chart-scale";
import { ChartReadouts, type ChartReadout } from "./readouts";
import { partColor, type ChartTone } from "./tones";
import { PlusGrid } from "./plus-grid";

export interface LineSeries {
  id: string;
  /** Legend and tooltip name, for example "Actual" or "Plan". */
  label: string;
  /** One value per x label; null leaves a gap. Money is integer poisha. */
  values: readonly (number | null)[];
  /** A colour with a meaning: money in (success), money out (attention). Default: the theme's main and grey lines. */
  tone?: ChartTone;
}

export interface LineChartProps {
  /** Title with units, for example "Monthly spending, BDT thousands". */
  title: string;
  /** X axis labels, for example months: "Jun", "Jul". */
  labels: readonly string[];
  /** Longer labels for tooltips and the table, for example "June 2026". Defaults to `labels`. */
  fullLabels?: readonly string[];
  /**
   * Series in draw order. The first is the main line, with a soft fade under
   * it; the second is the grey comparison line. More series get other colours.
   */
  series: readonly LineSeries[];
  /** Sentence that summarises the trend; it is the chart's accessible name. */
  summary: string;
  /** Formats values in tooltips and the table, for example `formatTaka`. Default: plain number. */
  formatValue?: (value: number) => string;
  /** Formats axis ticks, for example poisha to thousands of taka. Defaults to `formatValue`. */
  formatTick?: (value: number) => string;
  /** Big figures across the top of the chart. */
  readouts?: readonly ChartReadout[];
  /**
   * The difference shown at the foot of the tooltip: `of[0]` minus `of[1]`
   * (series ids). A positive difference shows green, a negative one red.
   */
  difference?: { label: string; of: readonly [string, string] };
  /** Kept for older callers; the latest point is always marked. */
  highlightLast?: boolean;
  /** Plot height in pixels, axis labels included. Default 220. */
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
  { fill: "none", stroke: "var(--success)", strokeWidth: 1.5 },
  { fill: "none", stroke: "var(--danger)", strokeWidth: 1.5, strokeDasharray: "6 4" },
];

const SERIES_COLOR = ["var(--accent-text)", "var(--text-label)"];

function colorOf(index: number, tone?: ChartTone): string {
  if (tone) return partColor(0, tone);
  return SERIES_COLOR[index] ?? (EXTRA_STYLES[(index - 2) % EXTRA_STYLES.length]?.stroke as string) ?? "var(--text-muted)";
}

function seriesClass(index: number): string | undefined {
  return index === 0 ? "series" : index === 1 ? "series-2" : undefined;
}

/**
 * LineChart. Spec: design/components/standard/LineChart.
 * Hand-written SVG that fills its container's width: readouts on top, the
 * main line over a soft fade, a grey comparison line, dashed column guides
 * and the value axis on the right. Hover or focus a column (Tab, then arrow
 * keys) for the crosshair and a tooltip with every value and the difference;
 * "View as table" shows the numbers.
 */
export function LineChart({
  title,
  labels,
  fullLabels,
  series,
  summary,
  formatValue = String,
  formatTick,
  readouts,
  difference,
  height = 220,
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
  const ticks = niceTicks(Math.min(0, ...all), Math.max(0, ...all), 4);
  const tickLabels = ticks.map(tick);
  const longest = Math.max(...tickLabels.map((t) => t.length));

  const plotTop = 16;
  const plotBottom = height - 26;
  const left = 4;
  const right = width - Math.max(34, Math.round(longest * 7 + 14));
  const y = linearScale([ticks[0] ?? 0, ticks[ticks.length - 1] ?? 1], [plotBottom, plotTop]);
  const xs = pointPositions(count, left, right, 18);
  const step = count > 1 ? (xs[1] ?? 0) - (xs[0] ?? 0) : right - left;
  const nameOf = (i: number) => fullLabels?.[i] ?? labels[i] ?? "";

  const describe = (i: number) =>
    `${nameOf(i)}: ${series.map((s) => `${s.label} ${s.values[i] == null ? "no data" : formatValue(s.values[i] as number)}`).join(", ")}`;

  const legend =
    series.length > 1 ? (
      <span className="bb-legend">
        {series.map((s, i) => (
          <span key={s.id}>
            <i className="bb-legend__bar" style={{ background: colorOf(i, s.tone) }} aria-hidden />
            {s.label}
          </span>
        ))}
      </span>
    ) : undefined;

  const active = marks.active;
  const activeX = active !== null ? xs[active] : undefined;
  const primary = series[0];
  // A fill under every line, each in its own colour; the main line's is the strongest.
  const areas = series.map((s) => segments(s.values.map((v, i) => (v === null ? null : { x: xs[i] ?? 0, y: y(v) }))));
  // Grid squares one value step tall, so the horizontal lines sit on the ticks.
  const cell = ticks.length > 1 ? (plotBottom - plotTop) / (ticks.length - 1) : 32;
  const lastIndex = primary ? primary.values.reduce<number>((at, v, i) => (v === null ? at : i), -1) : -1;
  const lastValue = lastIndex >= 0 ? primary?.values[lastIndex] : null;

  const diffAt = (i: number): number | null => {
    if (!difference) return null;
    const a = series.find((s) => s.id === difference.of[0])?.values[i];
    const b = series.find((s) => s.id === difference.of[1])?.values[i];
    return a == null || b == null ? null : a - b;
  };
  const activeDiff = active !== null ? diffAt(active) : null;
  const topValue = active !== null ? Math.max(...series.map((s) => s.values[active] ?? -Infinity)) : null;

  return (
    <ChartFrame
      title={title}
      // With readouts on top, the legend sits under them, right above the lines.
      legend={readouts && readouts.length > 0 ? undefined : legend}
      status={status}
      isEmpty={isEmpty}
      empty={empty}
      error={error}
      height={height}
      hero={headline ? <ChartHero headline={headline} /> : undefined}
      tableToggle={{ open: tableOpen, onToggle: () => setTableOpen((o) => !o) }}
      className={["bb-linechart", className].filter(Boolean).join(" ")}
    >
      {readouts && readouts.length > 0 ? (
        <>
          <ChartReadouts items={readouts} />
          {legend ? <div className="bb-linechart__legend">{legend}</div> : null}
        </>
      ) : null}
      <div ref={wrapRef} className="relative w-full">
        <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} role="group" aria-label={summary} className="relative block overflow-visible">
          <defs>
            {series.map((s, i) => (
              <linearGradient key={s.id} id={`${gradientId}-${i}`} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0" style={{ stopColor: colorOf(i, s.tone), stopOpacity: i === 0 ? 0.26 : 0.16 }} />
                <stop offset="1" style={{ stopColor: colorOf(i, s.tone), stopOpacity: 0 }} />
              </linearGradient>
            ))}
          </defs>
          <PlusGrid id={`${gradientId}-grid`} x={left} y={plotTop} width={right - left} height={plotBottom - plotTop} size={cell} />
          <g aria-hidden>
            {areas
              .map((runs, i) => ({ runs, i }))
              .reverse()
              .map(({ runs, i }) =>
                runs.map((run, r) =>
                  run.length > 1 ? (
                    <g key={`area-${i}-${r}`}>
                      {/* FUI: straight edges. Standard: the same fill under the smooth curve. */}
                      <polygon
                        className="area standard:hidden"
                        fill={`url(#${gradientId}-${i})`}
                        points={[...run.map((p) => `${p.x},${p.y}`), `${run[run.length - 1]?.x},${y(0)}`, `${run[0]?.x},${y(0)}`].join(" ")}
                      />
                      <path
                        className="area fui:hidden"
                        fill={`url(#${gradientId}-${i})`}
                        d={`${smoothPath(run)} L${run[run.length - 1]?.x},${y(0)} L${run[0]?.x},${y(0)} Z`}
                      />
                    </g>
                  ) : null,
                ),
              )}
            <line className="axis" x1={left} y1={y(0)} x2={right} y2={y(0)} />
            {/* The value axis on the right, as figures only. */}
            {ticks.map((t, i) => (
              <text key={t} className="bb-linechart__ytick" x={right + 10} y={y(t) + 4} textAnchor="start">
                {tickLabels[i]}
              </text>
            ))}
            {labels.map((label, i) => (
              <text
                key={`${label}-${i}`}
                className={["bb-linechart__xtick fui:uppercase", active === i ? "is-on" : ""].join(" ")}
                x={xs[i]}
                y={height - 6}
                textAnchor={i === 0 && count > 1 ? "start" : i === count - 1 && count > 1 ? "end" : "middle"}
                dx={i === 0 && count > 1 ? -4 : i === count - 1 && count > 1 ? 4 : 0}
              >
                {label}
              </text>
            ))}
            {series
              .map((s, index) => ({ s, index }))
              .reverse()
              .map(({ s, index }) =>
                segments(s.values.map((v, i) => (v === null ? null : { x: xs[i] ?? 0, y: y(v) }))).map((run, r) => {
                  const style = s.tone ? { stroke: colorOf(index, s.tone), opacity: 1, ["--line-glow" as string]: colorOf(index, s.tone) } : index > 1 ? EXTRA_STYLES[(index - 2) % EXTRA_STYLES.length] : undefined;
                  return (
                    <g key={`${s.id}-${r}`}>
                      {/* FUI: a straight line between points. Standard: a smooth curve through the same points. */}
                      <polyline className={[seriesClass(index), "standard:hidden"].filter(Boolean).join(" ")} style={style} points={run.map((p) => `${p.x},${p.y}`).join(" ")} />
                      <path className={[seriesClass(index), "fui:hidden"].filter(Boolean).join(" ")} style={{ fill: "none", ...style }} d={smoothPath(run)} />
                    </g>
                  );
                }),
              )}
            {/* The latest point of the main line, so "now" is easy to find. */}
            {lastValue != null && active === null ? (
              <circle className="bb-linechart__now" cx={xs[lastIndex]} cy={y(lastValue)} r={4} style={primary?.tone ? { fill: colorOf(0, primary.tone) } : undefined} />
            ) : null}
            {/* Crosshair: a dashed line with a marker at each end, and a dot on every line. */}
            {activeX !== undefined && active !== null ? (
              <g className={["bb-linechart__cross", marks.focused ? "is-focus" : ""].join(" ")}>
                <line x1={activeX} y1={plotTop - 6} x2={activeX} y2={plotBottom} />
                <path d={`M${activeX - 4},${plotTop - 10} h8 l-4,6 z`} />
                <path d={`M${activeX - 4},${plotBottom + 6} h8 l-4,-6 z`} />
                {series.map((s, index) =>
                  s.values[active] == null ? null : (
                    <circle
                      key={s.id}
                      className={index === 0 ? "dot dot--main" : "dot"}
                      cx={activeX}
                      cy={y(s.values[active] as number)}
                      r={index === 0 ? 5 : 4}
                      style={s.tone || index > 0 ? { fill: colorOf(index, s.tone) } : undefined}
                    />
                  ),
                )}
              </g>
            ) : null}
          </g>
          {xs.map((x, i) => {
            const x0 = Math.max(left, x - step / 2);
            const x1 = Math.min(right, x + step / 2);
            return (
              <rect
                key={i}
                {...marks.props(i)}
                x={x0}
                y={plotTop - 12}
                width={Math.max(x1 - x0, 1)}
                height={plotBottom - plotTop + 18}
                role="img"
                aria-label={describe(i)}
                className="bb-linechart__hit cursor-crosshair outline-none"
                style={{ fill: "transparent" }}
              />
            );
          })}
        </svg>
        {active !== null && activeX !== undefined && (
          <ChartTooltip x={activeX} y={(topValue != null && Number.isFinite(topValue) ? y(topValue) : plotTop) - 6} containerWidth={width}>
            <span className="bb-linechart__tip">
              <span className="bb-linechart__tiptitle">{nameOf(active)}</span>
              {series.map((s, i) => (
                <span key={s.id} className="bb-linechart__tiprow">
                  <i style={{ background: colorOf(i, s.tone) }} aria-hidden />
                  <b>{s.values[active] == null ? "No data" : formatValue(s.values[active] as number)}</b>
                  <span>{s.label}</span>
                </span>
              ))}
              {difference && activeDiff !== null ? (
                <span className={["bb-linechart__tipdiff", activeDiff < 0 ? "is-down" : "is-up"].join(" ")}>
                  <span aria-hidden>{activeDiff < 0 ? "▼" : "▲"}</span>
                  <b>{formatValue(Math.abs(activeDiff))}</b>
                  <span>{difference.label}</span>
                </span>
              ) : null}
            </span>
          </ChartTooltip>
        )}
      </div>
      <ChartDataTable
        caption={title}
        rowHeader="Period"
        columns={[...series.map((s) => ({ key: s.id, header: s.label })), ...(difference ? [{ key: "diff", header: difference.label }] : [])]}
        rows={labels.map((_, i) => {
          const d = diffAt(i);
          return {
            id: String(i),
            label: nameOf(i),
            values: [
              ...series.map((s) => (s.values[i] == null ? "No data" : formatValue(s.values[i] as number))),
              ...(difference ? [d === null ? "No data" : `${d < 0 ? "−" : ""}${formatValue(Math.abs(d))}`] : []),
            ],
          };
        })}
        visible={tableOpen}
      />
    </ChartFrame>
  );
}
