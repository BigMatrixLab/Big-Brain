import { useState, type CSSProperties, type ReactNode } from "react";
import { cx } from "../lib/cx";
import { ChartDataTable, ChartFrame, type ChartStatus } from "./chart-parts";
import { partColor, percentOf, type ChartTone } from "./tones";

export interface StackedSeries {
  id: string;
  /** Legend name: "Submitted", "Late". */
  label: string;
  tone?: ChartTone;
}

export interface StackedRow {
  id: string;
  /** Row name: "This week", "Week 46". */
  label: string;
  /** One value per series, in order. */
  values: readonly number[];
  /** The whole bar. Defaults to the sum of `values`; a larger total leaves the rest empty. */
  total?: number;
}

export interface StackedBarProps {
  /** Title with units: "Log Book, people". */
  title: string;
  series: readonly StackedSeries[];
  rows: readonly StackedRow[];
  formatValue?: (value: number) => string;
  /** Accessible summary. Defaults to every row with its parts. */
  summary?: string;
  status?: ChartStatus;
  empty?: ReactNode;
  error?: ReactNode;
  className?: string;
}

/**
 * StackedBar: one horizontal bar per row, split into parts that add up to the
 * row's total. For status breakdowns (Log Book submitted, late, missing) and
 * other shares that compare across rows. Every part's number is in the legend
 * and in "View as table".
 */
export function StackedBar({ title, series, rows, formatValue = String, summary, status = "ready", empty, error, className }: StackedBarProps) {
  const [tableOpen, setTableOpen] = useState(false);
  const colors = series.map((s, i) => partColor(i, s.tone));
  const totalOf = (row: StackedRow) => Math.max(row.total ?? 0, row.values.reduce((a, b) => a + Math.max(0, b), 0));
  const isEmpty = rows.length === 0 || rows.every((r) => totalOf(r) === 0);
  const isCells = (row: StackedRow) => {
    const total = totalOf(row);
    return total > 0 && total <= 40 && Number.isInteger(total) && row.values.every((v) => Number.isInteger(v));
  };

  const describe = (row: StackedRow) => {
    const total = totalOf(row);
    return `${row.label}: ${series.map((s, i) => `${s.label} ${formatValue(row.values[i] ?? 0)}`).join(", ")}, of ${formatValue(total)}`;
  };

  const legend = (
    <span className="bb-legend">
      {series.map((s, i) => (
        <span key={s.id}>
          <i className="bb-stack__swatch" style={{ "--part": colors[i] } as CSSProperties} aria-hidden />
          {s.label}
        </span>
      ))}
    </span>
  );

  return (
    <ChartFrame
      title={title}
      legend={legend}
      status={status}
      isEmpty={isEmpty}
      empty={empty}
      error={error}
      height={rows.length * 44}
      tableToggle={{ open: tableOpen, onToggle: () => setTableOpen((o) => !o) }}
      className={cx("bb-stack", className)}
    >
      <ul className="m-0 flex list-none flex-col gap-3 p-0" aria-label={summary}>
        {rows.map((row) => {
          const total = totalOf(row);
          return (
            <li key={row.id} className="bb-stack__row">
              <span className="bb-stack__head">
                <span className="bb-stack__label">{row.label}</span>
                <span className="bb-stack__counts">
                  {series.map((s, i) =>
                    (row.values[i] ?? 0) > 0 ? (
                      <span key={s.id} style={{ "--part": colors[i] } as CSSProperties}>
                        {formatValue(row.values[i] ?? 0)} {s.label.toLowerCase()}
                      </span>
                    ) : null,
                  )}
                </span>
              </span>
              {isCells(row) ? (
                // Small whole counts (people): one block per unit, coloured by its part; the rest stay empty.
                <span className="bb-stack__bar bb-stack__bar--cells" role="img" aria-label={describe(row)} style={{ "--cells": total } as CSSProperties}>
                  {series.flatMap((s, i) =>
                    Array.from({ length: Math.max(0, row.values[i] ?? 0) }, (_, k) => (
                      <i key={`${s.id}-${k}`} className="is-on" style={{ "--part": colors[i] } as CSSProperties} />
                    )),
                  )}
                  {Array.from({ length: Math.max(0, total - row.values.reduce((a, b) => a + Math.max(0, b), 0)) }, (_, k) => (
                    <i key={`rest-${k}`} />
                  ))}
                </span>
              ) : (
                <span className="bb-stack__bar" role="img" aria-label={describe(row)}>
                  {series.map((s, i) => {
                    const value = Math.max(0, row.values[i] ?? 0);
                    if (value === 0) return null;
                    return <i key={s.id} style={{ "--part": colors[i], width: `${(value / (total || 1)) * 100}%` } as CSSProperties} />;
                  })}
                </span>
              )}
              <span className="bb-stack__scale" aria-hidden>
                <span>0</span>
                <span>{percentOf(row.values[0] ?? 0, total)}% {series[0]?.label.toLowerCase()}</span>
                <span>{formatValue(total)}</span>
              </span>
            </li>
          );
        })}
      </ul>
      <ChartDataTable
        caption={title}
        rowHeader="Row"
        columns={[...series.map((s) => ({ key: s.id, header: s.label })), { key: "total", header: "Total" }]}
        rows={rows.map((r) => ({ id: r.id, label: r.label, values: [...series.map((_, i) => formatValue(r.values[i] ?? 0)), formatValue(totalOf(r))] }))}
        visible={tableOpen}
      />
    </ChartFrame>
  );
}
