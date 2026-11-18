/** Keyboard helpers shared by Menu, Tabs and SegmentedControl. Pure, so they are unit tested. */

export type Orientation = "horizontal" | "vertical";

/**
 * Next index for a roving focus list. Skips disabled entries and wraps.
 * Returns null when the key is not a navigation key or nothing is enabled.
 */
export function nextRovingIndex(
  key: string,
  current: number,
  disabled: readonly boolean[],
  orientation: Orientation,
): number | null {
  const count = disabled.length;
  if (count === 0) return null;
  const prevKey = orientation === "horizontal" ? "ArrowLeft" : "ArrowUp";
  const nextKey = orientation === "horizontal" ? "ArrowRight" : "ArrowDown";
  const enabled = (i: number) => disabled[i] !== true;

  if (key === "Home" || key === "End") {
    const order = key === "Home" ? range(count) : range(count).reverse();
    return order.find(enabled) ?? null;
  }
  if (key !== prevKey && key !== nextKey) return null;
  const step = key === nextKey ? 1 : -1;
  for (let n = 1; n <= count; n += 1) {
    const i = (((current + step * n) % count) + count) % count;
    if (enabled(i)) return i;
  }
  return null;
}

/**
 * Type-ahead: the first enabled label after `from` (wrapping) that starts with
 * `query`, ignoring case. Repeating one letter cycles through matches.
 */
export function typeaheadMatch(
  labels: readonly string[],
  disabled: readonly boolean[],
  from: number,
  query: string,
): number | null {
  const q = query.toLocaleLowerCase();
  if (!q) return null;
  const count = labels.length;
  const sameLetter = q.length > 1 && [...q].every((c) => c === q[0]);
  const needle = sameLetter ? q[0]! : q;
  // A fresh single letter or a repeated letter starts after the current item;
  // a longer word keeps matching the current item while it still fits.
  const start = q.length === 1 || sameLetter ? 1 : 0;
  for (let n = start; n < count + start; n += 1) {
    const i = (((from + n) % count) + count) % count;
    if (disabled[i] === true) continue;
    if ((labels[i] ?? "").toLocaleLowerCase().startsWith(needle)) return i;
  }
  return null;
}

/** True for a single printable character typed without Ctrl, Alt or Meta. */
export function isPrintableKey(event: { key: string; ctrlKey: boolean; altKey: boolean; metaKey: boolean }): boolean {
  return event.key.length === 1 && event.key !== " " && !event.ctrlKey && !event.altKey && !event.metaKey;
}

function range(count: number): number[] {
  return Array.from({ length: count }, (_, i) => i);
}
