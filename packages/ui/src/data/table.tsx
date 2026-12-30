import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type HTMLAttributes,
  type KeyboardEvent,
  type MouseEvent,
  type ReactNode,
} from "react";
import { ArrowDown, ArrowUp, Check, ChevronsUpDown, X } from "lucide-react";
import { Button } from "../actions/button";
import { cardCodeStyle } from "../lib/card-code";
import { CardScroll } from "../lib/card-scroll";
import { cx } from "../lib/cx";
import { rollDigits } from "../display/rolling-number";
import {
  nextSort,
  sortRows,
  summariseSelection,
  toggleAll,
  toggleOne,
  type SortDirection,
  type SortState,
  type SortValue,
} from "./table-sort";

export type { SortDirection, SortState, SortValue } from "./table-sort";

export type TableAlign = "start" | "center" | "end";

export interface TableColumn<Row> {
  /** Stable id, used for sorting and React keys. */
  id: string;
  /** Header content. Sentence case. */
  header: ReactNode;
  /** Renders the cell for a row. */
  cell: (row: Row, index: number) => ReactNode;
  /** Numbers and money: right-aligned, mono, tabular figures (`is-num`). */
  numeric?: boolean;
  /** Text alignment. Defaults to `end` for numeric columns, `start` otherwise. */
  align?: TableAlign;
  /** Makes the column sortable on the client. Return integer poisha for money, a Date or ms for dates. */
  sortValue?: (row: Row) => SortValue;
  /** Direction used the first time the header is pressed. Defaults to descending for numeric columns. */
  firstSortDirection?: SortDirection;
  /** Keep the header for screen readers only (for example an avatar column). */
  hideHeader?: boolean;
  /** CSS width for the column, for example "36px" or "30%". */
  width?: string;
  /** Extra classes on every body cell of this column. */
  cellClassName?: string;
}

export type TableStatus = "ready" | "loading" | "error";

export interface TableProps<Row> {
  columns: readonly TableColumn<Row>[];
  rows: readonly Row[];
  /** Stable id for each row; used for selection and keys. */
  getRowId: (row: Row) => string;
  /** Accessible name of the table, read before its rows. Rendered as a hidden caption. */
  caption: string;

  /** Current sort (controlled). Pass with `onSortChange`. */
  sort?: SortState | null;
  /** Initial sort when uncontrolled. */
  defaultSort?: SortState | null;
  onSortChange?: (sort: SortState) => void;
  /** Sort rows on the client with `sortValue`. Turn off when the server sorts. Default true. */
  clientSort?: boolean;

  /** Adds a checkbox column, select-all and the bulk bar. */
  selectable?: boolean;
  /** Selected row ids (controlled). Pass with `onSelectionChange`. */
  selectedIds?: ReadonlySet<string>;
  defaultSelectedIds?: Iterable<string>;
  onSelectionChange?: (ids: Set<string>) => void;
  /** Names a row for its checkbox: "Select Nadia Karim". Required when selectable. */
  getRowLabel?: (row: Row) => string;
  /** Actions in the bulk bar. Receives the selected rows and a function that clears the selection. */
  bulkActions?: (selected: Row[], clear: () => void) => ReactNode;

  /** Row actions, shown on hover and focus (always on touch screens). Usually icon buttons and a More menu trigger. */
  rowActions?: (row: Row) => ReactNode;
  /** Shows the row actions all the time, not only on hover and focus. For tables whose actions are the point (Files). */
  rowActionsAlways?: boolean;
  /** Makes rows open something. Rows become focusable; Enter or Space opens them. */
  onRowClick?: (row: Row) => void;
  /** Extra attributes on a row, such as drag handlers. */
  rowProps?: (row: Row) => HTMLAttributes<HTMLTableRowElement>;

  /** Loading shows skeleton rows; error shows the `error` slot in place of rows. */
  status?: TableStatus;
  /** Number of skeleton rows while loading. Default 5. */
  loadingRows?: number;
  /** Shown inside the card when there are no rows. Usually an EmptyState. */
  empty?: ReactNode;
  /** Shown inside the card when loading failed. Say what happened and offer Retry. */
  error?: ReactNode;

  /** Tighter rows. */
  compact?: boolean;
  /** Limits the height; the header then sticks while the body scrolls. For example "420px". */
  maxHeight?: string;
  /** FUI's sub header line under the caption: "4 projects". Defaults to the row count and the sort. Standard hides it. */
  meta?: ReactNode;
  /** Inside the card, under the rows: usually a "View all" link. */
  footer?: ReactNode;
  /**
   * Standard: the card's visible title, inside the card above the rows (FUI names the card with its own bar
   * from `caption`, so this head never shows there).
   */
  title?: ReactNode;
  /** Heading level for `title`. Default 2. */
  titleLevel?: 2 | 3;
  /** Standard: a short line beside the title, such as "37 documents" or "Showing 25 of 140 entries". */
  titleMeta?: ReactNode;
  /** Standard: buttons at the head's right end, such as Clear filters. */
  titleActions?: ReactNode;
  className?: string;
  /** "viewport": in FUI the rows stop at the bottom of the window and scroll inside the card. See CardScroll. */
  fit?: "viewport";
  /** More rows can be loaded: reaching the end of the table loads them (see CardScroll). */
  onReachEnd?: () => void;
}

const SKELETON_WIDTHS = ["72%", "48%", "60%", "40%", "66%", "54%"];
const INTERACTIVE = "a, button, input, label, select, textarea, [role='menu'], [role='menuitem'], [data-row-click='ignore']";

function alignFor<Row>(column: TableColumn<Row>): TableAlign {
  return column.align ?? (column.numeric ? "end" : "start");
}

function alignStyle(align: TableAlign): CSSProperties | undefined {
  if (align === "start") return undefined;
  return { textAlign: align === "end" ? "right" : "center" };
}

/** Value that is controlled when `value` is given, otherwise kept in state. `onChange` fires either way. */
function useControllable<T>(value: T | undefined, initial: () => T, onChange: (next: T) => void) {
  const [inner, setInner] = useState<T>(initial);
  const controlled = value !== undefined;
  const onChangeRef = useRef(onChange);
  useEffect(() => {
    onChangeRef.current = onChange;
  });
  const set = useCallback(
    (next: T) => {
      if (!controlled) setInner(next);
      onChangeRef.current(next);
    },
    [controlled],
  );
  return [controlled ? value : inner, set] as const;
}

/** Native checkbox with the Checkbox component's `bb-check` markup; supports indeterminate. */
function RowCheck({
  checked,
  indeterminate = false,
  label,
  onChange,
  disabled,
}: {
  checked: boolean;
  indeterminate?: boolean;
  label: string;
  onChange: () => void;
  disabled?: boolean;
}) {
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (ref.current) ref.current.indeterminate = indeterminate;
  }, [indeterminate]);
  return (
    <label className="bb-check" data-row-click="ignore">
      <input ref={ref} type="checkbox" checked={checked} aria-label={label} disabled={disabled} onChange={onChange} />
    </label>
  );
}

/**
 * Table. Spec: design/components/standard/Table.
 * Real `<table>` with sortable headers (`aria-sort` on the `<th>`), row selection
 * with a bulk bar, row actions, clickable rows, and loading, empty and error states.
 */
export function Table<Row>({
  columns,
  rows,
  getRowId,
  caption,
  sort: sortProp,
  defaultSort = null,
  onSortChange,
  clientSort = true,
  selectable = false,
  selectedIds,
  defaultSelectedIds,
  onSelectionChange,
  getRowLabel,
  bulkActions,
  rowActions,
  rowActionsAlways = false,
  onRowClick,
  rowProps,
  status = "ready",
  loadingRows = 5,
  empty,
  error,
  compact = false,
  maxHeight,
  meta,
  footer,
  title,
  titleLevel = 2,
  titleMeta,
  titleActions,
  className,
  fit,
  onReachEnd,
}: TableProps<Row>) {
  const [sort, setSort] = useControllable<SortState | null>(
    sortProp,
    () => defaultSort,
    (next) => {
      if (next) onSortChange?.(next);
    },
  );
  const [selected, setSelected] = useControllable<ReadonlySet<string>>(
    selectedIds,
    () => new Set(defaultSelectedIds ?? []),
    (next) => onSelectionChange?.(new Set(next)),
  );

  const sortedRows = useMemo(() => {
    if (!clientSort || !sort) return rows.slice();
    const column = columns.find((c) => c.id === sort.columnId);
    return sortRows(rows, column?.sortValue, sort.direction);
  }, [rows, columns, sort, clientSort]);

  const rowIds = useMemo(() => sortedRows.map(getRowId), [sortedRows, getRowId]);
  const selectedRows = useMemo(() => sortedRows.filter((row) => selected.has(getRowId(row))), [sortedRows, selected, getRowId]);
  const summary = summariseSelection(rowIds, selected);
  const clear = useCallback(() => setSelected(new Set()), [setSelected]);

  const ready = status === "ready";
  const colCount = columns.length + (selectable ? 1 : 0) + (rowActions ? 1 : 0);
  const labelFor = (row: Row) => getRowLabel?.(row) ?? getRowId(row);

  const handleRowClick = (row: Row) => (event: MouseEvent<HTMLTableRowElement>) => {
    if ((event.target as Element).closest(INTERACTIVE)) return;
    onRowClick?.(row);
  };
  const handleRowKey = (row: Row) => (event: KeyboardEvent<HTMLTableRowElement>) => {
    if (event.target !== event.currentTarget) return;
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      onRowClick?.(row);
    }
  };

  const showBulkBar = selectable && ready && selectedRows.length > 0;
  const Heading = `h${titleLevel}` as const;

  // FUI's sub header line: the count and the sort, unless the page names it.
  const sortedBy = sort ? columns.find((c) => c.id === sort.columnId)?.header : undefined;
  const headMeta =
    meta ??
    (ready
      ? [`${rows.length} ${rows.length === 1 ? "row" : "rows"}`, typeof sortedBy === "string" ? `sorted by ${sortedBy}` : null]
          .filter(Boolean)
          .join(" · ")
      : null);

  return (
    <div className={cx("flex min-w-0 flex-col", className)}>
      {showBulkBar && (
        <div className="bb-bulkbar flex min-w-0 flex-wrap items-center gap-3" role="region" aria-label="Bulk actions">
          <Check className="bb-ico" aria-hidden />
          <span aria-live="polite">{selectedRows.length} selected</span>
          <span className="bb-bulkbar__spacer" />
          {bulkActions?.(selectedRows, clear)}
          <Button
            variant="ghost"
            size="sm"
            icon={X}
            className="bb-btn--icon"
            aria-label="Clear selection"
            title="Clear selection"
            onClick={clear}
          />
        </div>
      )}
      {/* FUI draws a card round the table, with a top bar showing its caption. Standard hides the bar. */}
      <div className="bb-tablecard bb-cut" style={cardCodeStyle(caption)}>
        <div className="bb-panel__head bb-tablecard__head" aria-hidden>
          <span>
            <span className="bb-label block">{caption}</span>
          </span>
          {headMeta ? (
            <span>
              <span className="bb-panel__meta">{rollDigits(headMeta)}</span>
            </span>
          ) : null}
        </div>
        {/* Standard's head: the title, a count and actions inside the card. FUI never shows it. */}
        {title || titleMeta || titleActions ? (
          <div className="bb-tablecard__title fui:hidden">
            <span className="bb-tablecard__name">
              {title ? <Heading className="bb-tablecard__heading">{title}</Heading> : null}
              {titleMeta ? (
                <span className="bb-tablecard__meta" aria-live="polite">
                  {rollDigits(titleMeta)}
                </span>
              ) : null}
            </span>
            {titleActions ? <span className="bb-tablecard__actions">{titleActions}</span> : null}
          </div>
        ) : null}
        <CardScroll className="bb-tablewrap" fit={fit} onReachEnd={onReachEnd} style={maxHeight ? { maxHeight, overflowY: "auto" } : undefined}>
        <table className={cx("bb-table", compact && "bb-table--compact")} aria-busy={status === "loading" || undefined}>
          <caption className="bb-sr">{caption}</caption>
          <thead>
            <tr>
              {selectable && (
                <th scope="col" style={{ width: 36 }}>
                  <RowCheck
                    checked={summary === "all"}
                    indeterminate={summary === "some"}
                    label="Select all"
                    onChange={() => setSelected(toggleAll(rowIds, selected))}
                    disabled={!ready || rowIds.length === 0}
                  />
                </th>
              )}
              {columns.map((column) => {
                const align = alignFor(column);
                const active = sort?.columnId === column.id ? sort.direction : undefined;
                const SortIcon = active === "ascending" ? ArrowUp : active === "descending" ? ArrowDown : ChevronsUpDown;
                return (
                  <th
                    key={column.id}
                    scope="col"
                    aria-sort={column.sortValue ? (active ?? "none") : undefined}
                    style={{ ...alignStyle(align), width: column.width }}
                  >
                    {column.hideHeader ? (
                      <span className="bb-sr">{column.header}</span>
                    ) : column.sortValue ? (
                      <button
                        type="button"
                        className={cx(
                          "bb-th-sort inline-flex cursor-pointer items-center gap-1 whitespace-nowrap [letter-spacing:inherit] [text-transform:inherit]",
                          active && "text-text",
                        )}
                        onClick={() =>
                          setSort(nextSort(sort, column.id, column.firstSortDirection ?? (column.numeric ? "descending" : "ascending")))
                        }
                      >
                        {column.header}
                        <SortIcon className="bb-ico" aria-hidden />
                      </button>
                    ) : (
                      column.header
                    )}
                  </th>
                );
              })}
              {rowActions && (
                // Standard shows the "Actions" header; FUI keeps it for screen readers only (.bb-th-actions).
                <th scope="col" style={{ textAlign: "right" }}>
                  <span className="bb-th-actions">Actions</span>
                </th>
              )}
            </tr>
          </thead>
          <tbody>
            {status === "loading" &&
              Array.from({ length: loadingRows }, (_, r) => (
                <tr key={`skeleton-${r}`} aria-hidden>
                  {Array.from({ length: colCount }, (_, c) => {
                    const column = columns[c - (selectable ? 1 : 0)];
                    const numeric = column?.numeric ?? false;
                    return (
                      <td key={c} style={selectable && c === 0 ? { width: 36 } : undefined}>
                        <span
                          className={cx("bb-skel", numeric && "ml-auto")}
                          style={{ width: selectable && c === 0 ? 18 : SKELETON_WIDTHS[(r + c) % SKELETON_WIDTHS.length] }}
                        />
                      </td>
                    );
                  })}
                </tr>
              ))}
            {ready &&
              sortedRows.map((row, index) => {
                const id = getRowId(row);
                const isSelected = selected.has(id);
                return (
                  <tr
                    key={id}
                    {...rowProps?.(row)}
                    className={cx(
                      isSelected && "is-selected",
                      onRowClick &&
                        "cursor-pointer focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent-text",
                    )}
                    tabIndex={onRowClick ? 0 : undefined}
                    onClick={onRowClick ? handleRowClick(row) : undefined}
                    onKeyDown={onRowClick ? handleRowKey(row) : undefined}
                  >
                    {selectable && (
                      <td style={{ width: 36 }}>
                        <RowCheck
                          checked={isSelected}
                          label={`Select ${labelFor(row)}`}
                          onChange={() => setSelected(toggleOne(id, selected))}
                        />
                      </td>
                    )}
                    {columns.map((column) => (
                      <td
                        key={column.id}
                        className={cx(column.numeric && "is-num", column.cellClassName)}
                        style={column.numeric ? undefined : alignStyle(alignFor(column))}
                      >
                        {/* Numbers in plain cell markup roll in (and roll when they change). */}
                        {rollDigits(column.cell(row, index))}
                      </td>
                    ))}
                    {rowActions && (
                      <td style={{ textAlign: "right" }}>
                        <span className={rowActionsAlways ? "bb-rowactions opacity-100" : "bb-rowactions pointer-coarse:opacity-100"} data-row-click="ignore">
                          {rowActions(row)}
                        </span>
                      </td>
                    )}
                  </tr>
                );
              })}
          </tbody>
        </table>
        {/* Outside the table so the message fits the visible width even when columns scroll. */}
        {status === "error" && <div className="sticky left-0 p-4">{error}</div>}
        {ready && sortedRows.length === 0 && <div className="sticky left-0">{empty}</div>}
        </CardScroll>
        {footer ? <div className="bb-list__foot">{footer}</div> : null}
      </div>
    </div>
  );
}
