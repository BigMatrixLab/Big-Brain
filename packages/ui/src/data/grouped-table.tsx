import { type KeyboardEvent, type MouseEvent, type ReactNode } from "react";
import { ChevronDown, ChevronRight } from "lucide-react";
import { cardCodeStyle } from "../lib/card-code";
import { cx } from "../lib/cx";

export interface GroupedTableColumn<Row> {
  id: string;
  /** Header content. Sentence case. */
  header: ReactNode;
  cell: (row: Row) => ReactNode;
  /** Numbers and money: right-aligned, tabular figures (`is-num`). */
  numeric?: boolean;
  /** Keep the header for screen readers only (an actions column). */
  hideHeader?: boolean;
  /** CSS width for the column, for example "36px" or "30%". */
  width?: string;
  /** Extra classes on every body cell of this column. */
  cellClassName?: string;
}

/** A StatusTag tone, or one of six lane colours for groups with no status meaning (a board's lanes). */
export type GroupedTableTone = "neutral" | "amber" | "signal" | "done" | "red" | "lane-1" | "lane-2" | "lane-3" | "lane-4" | "lane-5" | "lane-6";

export interface GroupedTableGroup<Row> {
  id: string;
  /** The group's name in its header row: a lane or a stage. */
  name: string;
  /** Drawn in place of the plain name, such as a StatusTag with the stage's icon. It should still say `name`. */
  label?: ReactNode;
  rows: readonly Row[];
  /** The group's colour: its header band, the edge down its rows and its add button. Default neutral. */
  tone?: GroupedTableTone;
  /** Before the name: a status icon or a colour swatch. */
  leading?: ReactNode;
  /** After the count, such as a lane's total or its card limit. */
  meta?: ReactNode;
  /** Shown in place of rows when the group is open and has none. */
  empty?: ReactNode;
  /** The last row of an open group, such as an "Add card" button. */
  footer?: ReactNode;
}

export interface GroupedTableProps<Row> {
  /** Accessible name of the table. FUI shows it in the card's bar. */
  caption: string;
  columns: readonly GroupedTableColumn<Row>[];
  groups: readonly GroupedTableGroup<Row>[];
  getRowId: (row: Row) => string;
  /** Makes rows open something. Rows become focusable; Enter or Space opens them. Clicks on buttons and links inside a row do not. */
  onRowClick?: (row: Row) => void;
  /** The row whose detail is open: it gets the selected look. */
  selectedRowId?: string;
  rowClassName?: (row: Row) => string | undefined;
  /** Closed groups show only their header row. */
  collapsed: Readonly<Record<string, boolean>>;
  onCollapsedChange: (groupId: string, collapsed: boolean) => void;
  /** Loading shows skeleton rows in place of the groups. */
  status?: "ready" | "loading";
  loadingRows?: number;
  /** What a row is, for the count screen readers hear in each group header: ["card", "cards"]. */
  countNoun?: readonly [string, string];
  /** Standard: the card's visible title, above the rows. FUI names the card from `caption`. */
  title?: ReactNode;
  /** Standard: a short line beside the title ("12 cards"). FUI shows it in the card's bar. */
  titleMeta?: ReactNode;
  className?: string;
}

const SKELETON_WIDTHS = ["72%", "48%", "60%", "40%", "66%", "54%"];
const INTERACTIVE = "a, button, input, label, select, textarea, [role='menu'], [role='menuitem'], [role='dialog'], [data-row-click='ignore']";

/**
 * A table split into collapsible groups (a board's lanes, a pipeline's stages), in one table card.
 * Spec: design/components/standard/Table. Each group is a `<tbody>` led by a header row whose button
 * opens and closes it (`aria-expanded`); the count is in words for screen readers.
 */
export function GroupedTable<Row>({
  caption,
  columns,
  groups,
  getRowId,
  onRowClick,
  selectedRowId,
  rowClassName,
  collapsed,
  onCollapsedChange,
  status = "ready",
  loadingRows = 6,
  countNoun = ["row", "rows"],
  title,
  titleMeta,
  className,
}: GroupedTableProps<Row>) {
  const span = columns.length;

  const handleRowClick = (row: Row) => (event: MouseEvent<HTMLTableRowElement>) => {
    const target = event.target as Element;
    // Menus and calendars are portalled: their clicks still bubble here through React, but are not inside the row.
    if (!event.currentTarget.contains(target) || target.closest(INTERACTIVE)) return;
    onRowClick?.(row);
  };
  const handleRowKey = (row: Row) => (event: KeyboardEvent<HTMLTableRowElement>) => {
    if (event.target !== event.currentTarget) return;
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      onRowClick?.(row);
    }
  };

  return (
    <div className={cx("bb-tablecard bb-cut bb-gtable", className)} style={cardCodeStyle(caption)}>
      <div className="bb-panel__head bb-tablecard__head" aria-hidden>
        <span>
          <span className="bb-label block">{caption}</span>
        </span>
        {titleMeta ? (
          <span>
            <span className="bb-panel__meta">{titleMeta}</span>
          </span>
        ) : null}
      </div>
      {title || titleMeta ? (
        <div className="bb-tablecard__title fui:hidden">
          <span className="bb-tablecard__name">
            {title ? <h2 className="bb-tablecard__heading">{title}</h2> : null}
            {titleMeta ? <span className="bb-tablecard__meta">{titleMeta}</span> : null}
          </span>
        </div>
      ) : null}
      <div className="bb-tablewrap">
        <table className="bb-table" aria-busy={status === "loading" || undefined}>
          <caption className="bb-sr">{caption}</caption>
          <thead>
            <tr>
              {columns.map((column) => (
                <th key={column.id} scope="col" style={{ width: column.width, textAlign: column.numeric ? "right" : undefined }}>
                  {column.hideHeader ? <span className="bb-sr">{column.header}</span> : column.header}
                </th>
              ))}
            </tr>
          </thead>
          {status === "loading" ? (
            <tbody>
              {Array.from({ length: loadingRows }, (_, r) => (
                <tr key={r} aria-hidden>
                  {columns.map((column, c) => (
                    <td key={column.id}>
                      <span className={cx("bb-skel", column.numeric && "ml-auto")} style={{ width: SKELETON_WIDTHS[(r + c) % SKELETON_WIDTHS.length] }} />
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          ) : (
            groups.map((group, index) => {
              const closed = collapsed[group.id] ?? false;
              const count = group.rows.length;
              return (
                <tbody key={group.id} className={cx("bb-gtable__group", `bb-gtable__group--${group.tone ?? "neutral"}`, closed && "is-collapsed")}>
                  {/* Space before each group (the first too, below the column headers), so each reads as its own block. */}
                  <tr className={cx("bb-gtable__gap", index === 0 && "is-first")} aria-hidden>
                    <td colSpan={span} />
                  </tr>
                  <tr className="bb-gtable__head">
                    <th scope="rowgroup" colSpan={span}>
                      <span className="bb-gtable__headrow">
                        <button
                          type="button"
                          className="bb-gtable__toggle"
                          aria-expanded={!closed}
                          onClick={() => onCollapsedChange(group.id, !closed)}
                        >
                          {closed ? <ChevronRight className="bb-ico" aria-hidden /> : <ChevronDown className="bb-ico" aria-hidden />}
                          {group.leading}
                          {group.label ?? <span className="bb-gtable__name">{group.name}</span>}
                          <span className="bb-gtable__count">
                            <span aria-hidden>{count}</span>
                            <span className="bb-sr">, {count} {count === 1 ? countNoun[0] : countNoun[1]}</span>
                          </span>
                        </button>
                        {group.meta ? <span className="bb-gtable__meta">{group.meta}</span> : null}
                      </span>
                    </th>
                  </tr>
                  {closed
                    ? null
                    : group.rows.map((row) => {
                        const id = getRowId(row);
                        return (
                          <tr
                            key={id}
                            className={cx(
                              "bb-gtable__row",
                              id === selectedRowId && "is-selected",
                              onRowClick && "cursor-pointer focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent-text",
                              rowClassName?.(row),
                            )}
                            tabIndex={onRowClick ? 0 : undefined}
                            onClick={onRowClick ? handleRowClick(row) : undefined}
                            onKeyDown={onRowClick ? handleRowKey(row) : undefined}
                          >
                            {columns.map((column) => (
                              <td key={column.id} className={cx(column.numeric && "is-num", column.cellClassName)}>
                                {column.cell(row)}
                              </td>
                            ))}
                          </tr>
                        );
                      })}
                  {!closed && count === 0 && group.empty ? (
                    <tr className="bb-gtable__empty">
                      <td colSpan={span}>{group.empty}</td>
                    </tr>
                  ) : null}
                  {!closed && group.footer ? (
                    <tr className="bb-gtable__foot">
                      <td colSpan={span}>{group.footer}</td>
                    </tr>
                  ) : null}
                </tbody>
              );
            })
          )}
        </table>
      </div>
    </div>
  );
}
