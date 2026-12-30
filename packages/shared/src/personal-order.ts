/**
 * The order a person gave a list. What they have placed comes first, in their order; anything newer follows in the
 * list's own order, so nothing they put at the top is pushed down.
 */
export function inPersonalOrder<T extends { id: string }>(rows: readonly T[], saved: readonly string[]): T[] {
  const place = new Map(saved.map((id, i) => [id, i]));
  const end = saved.length;
  // Array sort is stable, so the rest keep the order they came in.
  return [...rows].sort((a, b) => (place.get(a.id) ?? end) - (place.get(b.id) ?? end));
}

/**
 * The whole order after someone arranged part of it (a search or filter hid the rest): the ids they arranged take the
 * places those same ids had, and the others stay where they are. Ids that are not in `all` are dropped.
 */
export function mergeOrder(all: readonly string[], arranged: readonly string[]): string[] {
  const known = new Set(all);
  const next = [...new Set(arranged)].filter((id) => known.has(id));
  const moving = new Set(next);
  let i = 0;
  return all.map((id) => (moving.has(id) ? next[i++]! : id));
}

/** `ids` with `id` moved to just before or after `target`. */
export function moveBeside(ids: readonly string[], id: string, target: string, side: "before" | "after"): string[] {
  if (id === target || !ids.includes(id) || !ids.includes(target)) return [...ids];
  const rest = ids.filter((x) => x !== id);
  const at = rest.indexOf(target) + (side === "after" ? 1 : 0);
  return [...rest.slice(0, at), id, ...rest.slice(at)];
}

export type OrderMove = "top" | "up" | "down";

/** The same, from a menu: to the top, or one place up or down. */
export function moveBy(ids: readonly string[], id: string, move: OrderMove): string[] {
  const at = ids.indexOf(id);
  const target = ids[move === "top" ? 0 : move === "up" ? at - 1 : at + 1];
  return at < 0 || target === undefined ? [...ids] : moveBeside(ids, id, target, move === "down" ? "after" : "before");
}
