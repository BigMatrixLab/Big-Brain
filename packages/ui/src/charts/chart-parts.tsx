import { useCallback, useEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import { ChevronRight } from "lucide-react";
import { cx } from "../lib/cx";
import { FloatingTip } from "../overlays/floating-tip";

/**
 * Width of an element, kept current with a ResizeObserver. `fallback` is used
 * for the static render. Returns a callback ref, so measuring starts whenever
 * the element mounts, including after a loading or error state.
 */
export function useElementWidth<T extends HTMLElement>(fallback: number): [(el: T | null) => void, number] {
  const [width, setWidth] = useState(fallback);
  const observer = useRef<ResizeObserver | null>(null);
  const ref = useCallback((el: T | null) => {
    observer.current?.disconnect();
    observer.current = null;
    if (!el) return;
    const measure = () => {
      const next = Math.floor(el.clientWidth);
      if (next > 0) setWidth(next);
    };
    measure();
    if (typeof ResizeObserver === "undefined") return;
    observer.current = new ResizeObserver(measure);
    observer.current.observe(el);
  }, []);
  useEffect(() => () => observer.current?.disconnect(), []);
  return [ref, width];
}

/**
 * Tooltip for a chart point or bar, using the Tooltip component's `bb-tooltip`
 * look. Sits below the anchor with its arrow pointing up, kept inside the chart.
 * Hidden from screen readers: the focused point or bar already carries the same text.
 */
export function ChartTooltip({ x, y, children }: { x: number; y: number; containerWidth?: number; children: ReactNode }) {
  // A zero-size anchor at the point; the tooltip itself is drawn on the top layer so cards never clip it.
  const [anchor, setAnchor] = useState<HTMLSpanElement | null>(null);
  return (
    <>
      <span ref={setAnchor} aria-hidden className="pointer-events-none" style={{ position: "absolute", left: x, top: y - 8, width: 0, height: 0 }} />
      <FloatingTip anchor={anchor} ariaHidden className="pointer-events-none whitespace-nowrap">
        {children}
      </FloatingTip>
    </>
  );
}

export interface ChartTableColumn {
  key: string;
  header: string;
}

/**
 * The chart's numbers as a table. Visually hidden until the person chooses
 * "View as table", but always there for screen readers.
 */
export function ChartDataTable({
  caption,
  rowHeader,
  columns,
  rows,
  visible,
}: {
  caption: string;
  rowHeader: string;
  columns: readonly ChartTableColumn[];
  rows: ReadonlyArray<{ id: string; label: string; values: readonly string[] }>;
  visible: boolean;
}) {
  return (
    <div className={visible ? "bb-tablewrap mt-3 shadow-none" : "bb-sr"}>
      <table className="bb-table bb-table--compact">
        <caption className="bb-sr">{caption}</caption>
        <thead>
          <tr>
            <th scope="col">{rowHeader}</th>
            {columns.map((c) => (
              <th key={c.key} scope="col" style={{ textAlign: "right" }}>
                {c.header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.id}>
              <td>{row.label}</td>
              {row.values.map((value, i) => (
                <td key={columns[i]?.key ?? i} className="is-num">
                  {value}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export type ChartStatus = "ready" | "loading" | "error";

/** Frame shared by the charts: figure, caption with title and legend, the body, and the table toggle. */
export function ChartFrame({
  title,
  legend,
  status,
  isEmpty,
  empty,
  error,
  height,
  tableToggle,
  className,
  children,
}: {
  title: ReactNode;
  legend?: ReactNode;
  status: ChartStatus;
  isEmpty: boolean;
  empty?: ReactNode;
  error?: ReactNode;
  height: number;
  tableToggle?: { open: boolean; onToggle: () => void };
  className?: string;
  children: ReactNode;
}) {
  let body = children;
  if (status === "loading") {
    body = (
      <div aria-busy="true" aria-label="Loading chart">
        <span className="bb-skel" style={{ height: height - 8, width: "100%" }} />
      </div>
    );
  } else if (status === "error") {
    body = <div style={{ minHeight: height }}>{error}</div>;
  } else if (isEmpty) {
    body = (
      <div className="flex items-center justify-center" style={{ minHeight: height }}>
        {empty ?? <span className="bb-muted">No data for this period</span>}
      </div>
    );
  }
  const showToggle = tableToggle && status === "ready" && !isEmpty;
  return (
    <figure className={cx("bb-chart m-0 min-w-0", className)}>
      <figcaption className="mb-2 flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
        <span className="bb-label standard:text-[14px] standard:text-text">{title}</span>
        {legend}
      </figcaption>
      {body}
      {showToggle && (
        // The same full-width link as "View all" at the foot of list cards (FUI); a text link in Standard.
        <button
          type="button"
          className="bb-chart__toggle bb-list__footlink bb-link w-full cursor-pointer border-0 text-left standard:mt-2 standard:w-auto standard:bg-transparent standard:p-0 standard:text-[13px]"
          onClick={tableToggle.onToggle}
          aria-expanded={tableToggle.open}
        >
          {tableToggle.open ? "Hide table" : "View as table"}
          <ChevronRight className={cx("bb-ico transition-transform", tableToggle.open && "rotate-90")} aria-hidden />
        </button>
      )}
    </figure>
  );
}

/** Roving focus for chart marks: arrow keys, Home and End move between them. */
export function useRovingMarks(count: number) {
  const refs = useRef<Array<SVGElement | null>>([]);
  const [active, setActive] = useState<number | null>(null);
  const [focused, setFocused] = useState(false);
  const [tabStop, setTabStop] = useState(0);

  const move = (to: number) => {
    const index = Math.max(0, Math.min(count - 1, to));
    setTabStop(index);
    refs.current[index]?.focus();
  };

  const props = (index: number) => ({
    ref: (el: SVGElement | null) => {
      refs.current[index] = el;
    },
    tabIndex: index === Math.min(tabStop, count - 1) ? 0 : -1,
    onFocus: () => {
      setActive(index);
      setFocused(true);
      setTabStop(index);
    },
    onBlur: () => {
      setFocused(false);
      setActive((a) => (a === index ? null : a));
    },
    onMouseEnter: () => setActive(index),
    onMouseLeave: () => {
      if (!focused) setActive(null);
    },
    onKeyDown: (event: { key: string; preventDefault: () => void }) => {
      const map: Record<string, number> = {
        ArrowRight: index + 1,
        ArrowDown: index + 1,
        ArrowLeft: index - 1,
        ArrowUp: index - 1,
        Home: 0,
        End: count - 1,
      };
      const to = map[event.key];
      if (to !== undefined) {
        event.preventDefault();
        move(to);
      } else if (event.key === "Escape") setActive(null);
    },
  });

  return { active, focused, props };
}
