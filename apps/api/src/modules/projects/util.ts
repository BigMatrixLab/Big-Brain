import type { Db } from "@big-brain/db";
import type { EntityId, ProjectRole } from "@big-brain/types";
import { formatDate } from "@big-brain/shared";
import type { BatchItem } from "drizzle-orm/batch";

/** Runs statements as one D1 batch (one transaction). Does nothing for an empty list. */
export async function runBatch(db: Db, items: BatchItem<"sqlite">[]): Promise<void> {
  if (items.length === 0) return;
  await db.batch(items as [BatchItem<"sqlite">, ...BatchItem<"sqlite">[]]);
}

/** Splits rows so each insert stays under D1's 100 bound parameters. */
export function chunks<T>(rows: readonly T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < rows.length; i += size) out.push(rows.slice(i, i + size));
  return out;
}

export type EntityScope = "solutions" | "lab" | "both";

export function scopeToIds(scope: EntityScope): EntityId[] {
  return scope === "both" ? ["solutions", "lab"] : [scope];
}

export function idsToScope(ids: readonly EntityId[]): EntityScope {
  const set = new Set(ids);
  return set.has("solutions") && set.has("lab") ? "both" : set.has("lab") ? "lab" : "solutions";
}

export function entityWords(ids: readonly EntityId[]): string {
  return ids.map((e) => (e === "lab" ? "Lab" : "Solutions")).join(" and ");
}

export function roleWord(role: ProjectRole): string {
  return role === "lead" ? "Lead" : role === "overseer" ? "Overseer" : "Member";
}

/** "Scriptor" -> "SCR", "Ledger Mobile" -> "LM", made unique against `taken` with a number. */
export function projectKey(name: string, taken: Iterable<string> = []): string {
  const words = name
    .normalize("NFKD")
    .replace(/[^A-Za-z0-9 ]/g, " ")
    .split(/\s+/)
    .filter(Boolean);
  let key = words.length === 0 ? "PRJ" : words.length === 1 ? words[0]!.slice(0, 3) : words.map((w) => w[0]).join("").slice(0, 3);
  key = key.toUpperCase();
  if (key.length < 2) key = `${key}X`;
  const used = new Set(taken);
  if (!used.has(key)) return key;
  for (let i = 2; ; i += 1) if (!used.has(`${key}${i}`)) return `${key}${i}`;
}

/** First word of a name that is not a title: "Dr Monir Uddin" -> "Monir". Used as the @mention handle. */
export function mentionHandle(name: string): string {
  const titles = new Set(["dr", "mr", "mrs", "ms", "md", "prof", "engr"]);
  const words = name.trim().split(/\s+/);
  return words.find((w) => !titles.has(w.replace(/\.$/, "").toLowerCase())) ?? words[0] ?? name;
}

/** Members whose "@Handle" appears in the text. */
export function mentionsIn(text: string, members: readonly { id: string; name: string }[]): { id: string; handle: string; name: string }[] {
  const out: { id: string; handle: string; name: string }[] = [];
  for (const m of members) {
    const handle = mentionHandle(m.name);
    const escaped = handle.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    if (new RegExp(`(^|\\s)@${escaped}(?![\\p{L}\\p{N}])`, "u").test(text) && !out.some((o) => o.id === m.id)) {
      out.push({ id: m.id, handle, name: m.name });
    }
  }
  return out;
}

export const POSITION_STEP = 1024;

/**
 * Position for an item inserted at `index` among `others` (positions of the
 * other items, ascending). One number, so a move writes one row. Null when the
 * gap is used up: the caller then renumbers the whole list.
 */
export function positionAt(others: readonly number[], index: number): number | null {
  const at = Math.max(0, Math.min(index, others.length));
  if (others.length === 0) return POSITION_STEP;
  if (at === 0) return others[0]! - POSITION_STEP;
  if (at === others.length) return others[others.length - 1]! + POSITION_STEP;
  const a = others[at - 1]!;
  const b = others[at]!;
  const mid = (a + b) / 2;
  return mid > a && mid < b && b - a > 1e-6 ? mid : null;
}

/**
 * Where to put an item at `index` among `others` (positions ascending, ties by id).
 * `renumber` is true when the neighbours must first be spread out (dense 1024 steps);
 * `position` already accounts for that.
 */
export function place(others: readonly number[], index: number): { position: number; renumber: boolean } {
  const direct = positionAt(others, index);
  if (direct !== null) return { position: direct, renumber: false };
  const dense = others.map((_, i) => (i + 1) * POSITION_STEP);
  return { position: positionAt(dense, index) ?? POSITION_STEP, renumber: true };
}

/** Ids in their new order after moving `id` to `index` (counted without the item itself). */
export function placeId(order: readonly string[], id: string, index: number): string[] {
  const rest = order.filter((x) => x !== id);
  const at = Math.max(0, Math.min(index, rest.length));
  return [...rest.slice(0, at), id, ...rest.slice(at)];
}

export function dateWords(day: string): string {
  return formatDate(`${day}T06:00:00Z`);
}

export const iso = (ms: number | null): string | null => (ms === null ? null : new Date(ms).toISOString());
