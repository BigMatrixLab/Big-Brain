/** Page numbers for Pagination. */

export type PageItem = { type: "page"; page: number } | { type: "gap"; key: string };

/**
 * First page, last page and `siblings` pages either side of the current one.
 * A gap of exactly one page shows that page instead of an ellipsis.
 * Example: page 2 of 16 gives 1 2 3 ... 16.
 */
export function getPageItems(page: number, pageCount: number, siblings = 1): PageItem[] {
  if (pageCount < 1) return [];
  const current = Math.min(Math.max(1, page), pageCount);
  const shown = new Set<number>([1, pageCount]);
  for (let p = current - siblings; p <= current + siblings; p += 1) {
    if (p >= 1 && p <= pageCount) shown.add(p);
  }
  const sorted = [...shown].sort((a, b) => a - b);
  const items: PageItem[] = [];
  let previous = 0;
  for (const p of sorted) {
    if (p - previous === 2) items.push({ type: "page", page: p - 1 });
    else if (p - previous > 2) items.push({ type: "gap", key: `gap-${previous}` });
    items.push({ type: "page", page: p });
    previous = p;
  }
  return items;
}

/** The two halves of a range: "21 to 40" shown, of "312" in total. Indian digit grouping. */
export function rangeParts(page: number, pageSize: number, total: number): { shown: string; total: string } {
  if (total <= 0) return { shown: "0", total: "0" };
  const from = (page - 1) * pageSize + 1;
  const to = Math.min(page * pageSize, total);
  const n = (value: number) => value.toLocaleString("en-IN");
  return { shown: `${n(from)} to ${n(to)}`, total: n(total) };
}

/** "21 to 40 of 312", with Indian digit grouping. */
export function describeRange(page: number, pageSize: number, total: number): string {
  const { shown, total: all } = rangeParts(page, pageSize, total);
  return `${shown} of ${all}`;
}
