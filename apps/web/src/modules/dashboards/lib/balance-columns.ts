/**
 * Splits items into two columns of about equal size, keeping their order
 * within each column: each item goes to the shorter column so far.
 */
export function balanceColumns<T>(items: readonly T[], size: (item: T) => number): [T[], T[]] {
  const columns: [T[], T[]] = [[], []];
  const heights = [0, 0];
  for (const item of items) {
    const i = (heights[0] ?? 0) <= (heights[1] ?? 0) ? 0 : 1;
    columns[i].push(item);
    heights[i] = (heights[i] ?? 0) + size(item);
  }
  return columns;
}
