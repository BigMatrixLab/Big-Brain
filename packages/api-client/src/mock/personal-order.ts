import { inPersonalOrder, mergeOrder } from "@big-brain/shared";
import { viewer } from "./transport";

/** The mock's personal orders, per viewer and list, as table personal_orders. */
const saved = new Map<string, string[]>();
const key = (list: "projects" | "git_projects") => `${viewer().id} ${list}`;

export function mockOrdered<T extends { id: string }>(list: "projects" | "git_projects", rows: readonly T[]): T[] {
  return inPersonalOrder(rows, saved.get(key(list)) ?? []);
}

export function saveMockOrder(list: "projects" | "git_projects", rows: readonly { id: string }[], ids: readonly string[]): void {
  saved.set(key(list), mergeOrder(mockOrdered(list, rows).map((r) => r.id), ids));
}

/** For tests. */
export function resetMockOrders(): void {
  saved.clear();
}
