/** Pure helpers for Table: sorting and selection. Kept free of React so they are easy to test. */

export type SortDirection = "ascending" | "descending";

export interface SortState {
  columnId: string;
  direction: SortDirection;
}

export type SortValue = string | number | Date | boolean | null | undefined;

const collator = new Intl.Collator("en", { numeric: true, sensitivity: "base" });

function normalise(value: SortValue): string | number | null {
  if (value === null || value === undefined) return null;
  if (value instanceof Date) return value.getTime();
  if (typeof value === "boolean") return value ? 1 : 0;
  if (typeof value === "number" && Number.isNaN(value)) return null;
  return value;
}

/**
 * Compares two sort values. Empty values (null, undefined, NaN) always sort
 * last, whatever the direction, so blanks never crowd the top of a table.
 */
export function compareSortValues(a: SortValue, b: SortValue, direction: SortDirection = "ascending"): number {
  const x = normalise(a);
  const y = normalise(b);
  if (x === null && y === null) return 0;
  if (x === null) return 1;
  if (y === null) return -1;
  let result: number;
  if (typeof x === "number" && typeof y === "number") result = x - y;
  else result = collator.compare(String(x), String(y));
  return direction === "ascending" ? result : -result;
}

/** Returns a sorted copy. Stable: rows with equal values keep their order. */
export function sortRows<Row>(rows: readonly Row[], getValue: ((row: Row) => SortValue) | undefined, direction: SortDirection): Row[] {
  if (!getValue) return rows.slice();
  return rows
    .map((row, index) => ({ row, index, value: getValue(row) }))
    .sort((a, b) => compareSortValues(a.value, b.value, direction) || a.index - b.index)
    .map((entry) => entry.row);
}

/**
 * The sort after a header is pressed. A new column starts in its first
 * direction (numbers usually descending, text ascending); pressing the
 * active column again flips it.
 */
export function nextSort(current: SortState | null, columnId: string, first: SortDirection = "ascending"): SortState {
  if (current && current.columnId === columnId) {
    return { columnId, direction: current.direction === "ascending" ? "descending" : "ascending" };
  }
  return { columnId, direction: first };
}

export type SelectionSummary = "none" | "some" | "all";

/** Whether none, some or all of the visible rows are selected (drives the select-all checkbox). */
export function summariseSelection(rowIds: readonly string[], selected: ReadonlySet<string>): SelectionSummary {
  if (rowIds.length === 0) return "none";
  let count = 0;
  for (const id of rowIds) if (selected.has(id)) count += 1;
  if (count === 0) return "none";
  return count === rowIds.length ? "all" : "some";
}

/** Select-all toggles: when every visible row is selected it clears them, otherwise it selects them all. */
export function toggleAll(rowIds: readonly string[], selected: ReadonlySet<string>): Set<string> {
  const next = new Set(selected);
  if (summariseSelection(rowIds, selected) === "all") for (const id of rowIds) next.delete(id);
  else for (const id of rowIds) next.add(id);
  return next;
}

/** Adds or removes one row. */
export function toggleOne(id: string, selected: ReadonlySet<string>): Set<string> {
  const next = new Set(selected);
  if (next.has(id)) next.delete(id);
  else next.add(id);
  return next;
}
