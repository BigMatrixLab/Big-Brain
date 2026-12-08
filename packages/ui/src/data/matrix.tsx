import { useMemo, useRef, useState, type CSSProperties, type HTMLAttributes, type KeyboardEvent, type ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import { AlarmClock, Check, Minus, X } from "lucide-react";
import { formatShortDhakaDate } from "@big-brain/shared";
import { cx } from "../lib/cx";
import { Avatar } from "../display/avatar";
import { FloatingTip } from "../overlays/floating-tip";

/** One person's Log Book state for one week. */
export type MatrixState = "submitted" | "late" | "missing" | "open" | "exempt" | "future";

export interface MatrixWeek {
  /** Week id, for example the Sunday's Dhaka day key "2026-11-15". */
  id: string;
  /** Short column head, for example "W47". */
  label: string;
  /** Sunday that starts the week (any instant inside the Sunday in Dhaka). */
  start: Date | string | number;
}

export interface MatrixPerson {
  id: string;
  name: string;
  /** Avatar initials. Defaults to the first letters of the first two words. */
  initials?: string;
  /** Photo URL: shown instead of the initials when there is one. */
  avatarUrl?: string;
  /** Role colour from the API, as a CSS colour (for example "var(--role-researcher)"). */
  roleColor?: string;
  /** State per week id. Weeks without a state show as Future. */
  weeks: Readonly<Record<string, MatrixState>>;
}

interface StateMeta {
  word: string;
  /** Lower-case word for the end of a cell label. */
  spoken: string;
  legend: string;
  className: string;
  icon?: LucideIcon;
}

export const MATRIX_STATES: Readonly<Record<MatrixState, StateMeta>> = {
  submitted: { word: "Submitted", spoken: "submitted", legend: "Submitted", className: "bb-cell--done", icon: Check },
  late: { word: "Late", spoken: "late", legend: "Late", className: "bb-cell--late", icon: AlarmClock },
  missing: { word: "Missing", spoken: "missing", legend: "Missing", className: "bb-cell--missing", icon: X },
  exempt: { word: "Exempt", spoken: "exempt", legend: "Exempt", className: "", icon: Minus },
  open: { word: "Open", spoken: "open, due Thursday", legend: "This week", className: "bb-cell--open" },
  future: { word: "Not due yet", spoken: "not due yet", legend: "Not due yet", className: "bb-cell--open opacity-50" },
};

const LEGEND_ORDER: MatrixState[] = ["submitted", "late", "missing", "exempt", "open", "future"];

export interface MatrixProps {
  weeks: readonly MatrixWeek[];
  /** People to show. Leave the CEO out: the CEO is exempt from the Log Book. */
  people: readonly MatrixPerson[];
  /** Accessible name of the grid, for example "Log Book, Lab, last 6 weeks". */
  label: string;
  /** Opens a person's log for a week (Enter, Space or click). Without it cells are focusable but inert. */
  onCellActivate?: (person: MatrixPerson, week: MatrixWeek, state: MatrixState) => void;
  /** Which states the legend shows. Defaults to the states in the grid. Pass false to hide it. */
  legend?: readonly MatrixState[] | false;
  /** Loading shows skeleton rows; error shows the `error` slot. */
  status?: "ready" | "loading" | "error";
  /** Shown when there are no people. */
  empty?: ReactNode;
  error?: ReactNode;
  /** Width of the name column. Default 190px, as in the preview. */
  nameWidth?: string;
  /** Optional renderer for a person's name, for example to link to a profile. */
  renderName?: (person: MatrixPerson) => ReactNode;
  className?: string;
}

function initialsOf(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? "")
    .join("");
}

/** "Ayesha Rahman, week of Sun 15 Nov: late". */
export function matrixCellLabel(personName: string, weekStart: MatrixWeek["start"], state: MatrixState): string {
  return `${personName}, week of ${formatShortDhakaDate(weekStart)}: ${MATRIX_STATES[state].spoken}`;
}

/** The coloured cell with its icon; also used by the legend. */
function CellFace({ state, className, children, ...rest }: HTMLAttributes<HTMLSpanElement> & { state: MatrixState }) {
  const meta = MATRIX_STATES[state];
  const Icon = meta.icon;
  return (
    <span className={cx("bb-cell", meta.className, className)} {...rest}>
      {Icon && <Icon className="bb-ico" aria-hidden />}
      {children}
    </span>
  );
}

/**
 * Matrix. Spec: design/components/standard/Matrix.
 * People by weeks for the Log Book. An ARIA grid: one Tab stop, arrow keys move
 * between cells, Home and End jump along a row, and every cell has a text label.
 */
export function Matrix({
  weeks,
  people,
  label,
  onCellActivate,
  legend,
  status = "ready",
  empty,
  error,
  nameWidth = "190px",
  renderName,
  className,
}: MatrixProps) {
  const [active, setActive] = useState<{ row: number; col: number }>({ row: 0, col: 0 });
  const [tip, setTip] = useState<{ row: number; col: number; el: HTMLElement } | null>(null);
  const gridRef = useRef<HTMLDivElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);

  const showTip = (row: number, col: number, cell: HTMLElement) => {
    setTip({ row, col, el: cell });
  };

  const legendStates = useMemo(() => {
    if (legend === false) return [];
    if (legend) return legend;
    const present = new Set<MatrixState>();
    for (const person of people) for (const week of weeks) present.add(person.weeks[week.id] ?? "future");
    return LEGEND_ORDER.filter((state) => present.has(state));
  }, [legend, people, weeks]);

  const gridStyle = {
    "--cols": weeks.length,
    // Lets a theme rebuild the columns (Standard stretches the weeks to fill the card).
    "--matrix-name-col": nameWidth,
    // The theme sets the cell width (--bb-cell-w); 36px when it does not.
    gridTemplateColumns: `${nameWidth} repeat(${weeks.length}, var(--bb-cell-w, 36px))`,
  } as CSSProperties;

  const focusCell = (row: number, col: number) => {
    const r = Math.max(0, Math.min(people.length - 1, row));
    const c = Math.max(0, Math.min(weeks.length - 1, col));
    setActive({ row: r, col: c });
    gridRef.current?.querySelector<HTMLElement>(`[data-cell="${r}-${c}"]`)?.focus();
  };

  const onKeyDown = (row: number, col: number) => (event: KeyboardEvent<HTMLElement>) => {
    const moves: Record<string, [number, number]> = {
      ArrowRight: [row, col + 1],
      ArrowLeft: [row, col - 1],
      ArrowDown: [row + 1, col],
      ArrowUp: [row - 1, col],
      Home: event.ctrlKey ? [0, 0] : [row, 0],
      End: event.ctrlKey ? [people.length - 1, weeks.length - 1] : [row, weeks.length - 1],
    };
    const move = moves[event.key];
    if (move) {
      event.preventDefault();
      focusCell(move[0], move[1]);
      return;
    }
    if ((event.key === "Enter" || event.key === " ") && onCellActivate) {
      event.preventDefault();
      activate(row, col);
    }
    if (event.key === "Escape") setTip(null);
  };

  const activate = (row: number, col: number) => {
    const person = people[row];
    const week = weeks[col];
    if (!person || !week) return;
    onCellActivate?.(person, week, person.weeks[week.id] ?? "future");
  };

  if (status === "error") return <div className={className}>{error}</div>;
  if (status === "ready" && people.length === 0) return <div className={className}>{empty}</div>;

  const tipPerson = tip ? people[tip.row] : undefined;
  const tipWeek = tip ? weeks[tip.col] : undefined;
  const tipState = tipPerson && tipWeek ? (tipPerson.weeks[tipWeek.id] ?? "future") : undefined;

  return (
    <div className={cx("bb-col min-w-0", className)} style={{ gap: 14 }}>
      <div ref={wrapRef} className="relative min-w-0">
        <div className="relative max-w-full overflow-x-auto pb-1">
          <div
            ref={gridRef}
            className="bb-matrix w-max"
            style={gridStyle}
            role="grid"
            aria-label={label}
            aria-busy={status === "loading" || undefined}
            aria-rowcount={people.length + 1}
            onMouseLeave={() => setTip(null)}
          >
            <div role="row" className="contents">
              <span role="columnheader">
                <span className="bb-sr">Person</span>
              </span>
              {weeks.map((week) => {
                // Share of people who logged the week (on time or late). FUI draws it as a meter under the label.
                const states = people.map((p) => p.weeks[week.id] ?? "future");
                const counted = states.filter((s) => s !== "exempt" && s !== "future");
                const logged = counted.filter((s) => s === "submitted" || s === "late").length;
                const pct = counted.length > 0 ? Math.round((logged / counted.length) * 100) : 0;
                const current = states.includes("open");
                return (
                  <span
                    key={week.id}
                    role="columnheader"
                    className={cx("bb-matrix__head", current && "is-current")}
                    title={`Week of ${formatShortDhakaDate(week.start)}`}
                  >
                    <span aria-hidden>{week.label}</span>
                    <span className="bb-sr">Week of {formatShortDhakaDate(week.start)}</span>
                    {status === "ready" && counted.length > 0 ? (
                      <span className="bb-matrix__meter" style={{ "--pct": `${pct}%` } as CSSProperties} aria-hidden />
                    ) : null}
                  </span>
                );
              })}
            </div>

            {status === "loading"
              ? Array.from({ length: 4 }, (_, r) => (
                  <div key={`skeleton-${r}`} role="row" className="contents" aria-hidden>
                    <span className="bb-matrix__name">
                      <span className="bb-skel rounded-pill" style={{ width: 24, height: 24 }} />
                      <span className="bb-skel" style={{ width: `${50 + ((r * 13) % 30)}%` }} />
                    </span>
                    {weeks.map((week) => (
                      <span key={week.id} className="bb-skel" style={{ height: 26 }} />
                    ))}
                  </div>
                ))
              : people.map((person, row) => (
                  <div key={person.id} role="row" className="contents">
                    <span role="rowheader" className="bb-matrix__name min-w-0">
                      {person.avatarUrl ? (
                        <Avatar name={person.name} src={person.avatarUrl} color={person.roleColor} size="sm" />
                      ) : (
                        <span className="bb-avatar bb-avatar--sm" style={{ "--role": person.roleColor } as CSSProperties} aria-hidden>
                          {person.initials ?? initialsOf(person.name)}
                        </span>
                      )}
                      <span className="bb-name truncate" style={{ "--role": person.roleColor } as CSSProperties}>
                        {renderName ? renderName(person) : person.name}
                      </span>
                    </span>
                    {weeks.map((week, col) => {
                      const state = person.weeks[week.id] ?? "future";
                      const isActive = active.row === row && active.col === col;
                      return (
                        <CellFace
                          key={week.id}
                          state={state}
                          role="gridcell"
                          tabIndex={isActive ? 0 : -1}
                          data-cell={`${row}-${col}`}
                          aria-label={matrixCellLabel(person.name, week.start, state)}
                          className={cx(onCellActivate && "cursor-pointer")}
                          onKeyDown={onKeyDown(row, col)}
                          onFocus={(event) => {
                            setActive({ row, col });
                            showTip(row, col, event.currentTarget);
                          }}
                          onBlur={() => setTip(null)}
                          onMouseEnter={(event) => showTip(row, col, event.currentTarget)}
                          onClick={() => {
                            setActive({ row, col });
                            activate(row, col);
                          }}
                        />
                      );
                    })}
                  </div>
                ))}
          </div>
        </div>
        {tip && tipPerson && tipWeek && tipState && (
          <FloatingTip anchor={tip.el} ariaHidden className="bb-charttip pointer-events-none whitespace-nowrap">
            Week of {formatShortDhakaDate(tipWeek.start)}: {MATRIX_STATES[tipState].word}
          </FloatingTip>
        )}
      </div>
      {legendStates.length > 0 && (
        <div className="bb-legend" aria-label="Legend" role="list">
          {legendStates.map((state) => (
            <span key={state} role="listitem">
              <CellFace state={state} className="h-[22px] w-[26px]" aria-hidden />
              {MATRIX_STATES[state].legend}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}
