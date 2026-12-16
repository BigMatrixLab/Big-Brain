import type { CardPriority, CardSummary, Lane, PersonRef } from "@big-brain/types";
import { dhakaDayKey, dhakaToUtc } from "@big-brain/shared";
import type { KanbanCardData, KanbanLaneRef } from "@big-brain/ui";

/** "2026-11-20" (a Dhaka calendar day) as an ISO instant at 17:00 Dhaka, the end of the working day. */
export function dueOnToIso(dueOn: string): string {
  const [y, m, d] = dueOn.split("-").map(Number);
  return dhakaToUtc(y ?? 1970, m ?? 1, d ?? 1, 17, 0).toISOString();
}

/** Days from today (Dhaka) to `day`: 0 today, 1 tomorrow, -2 two days ago. */
export function daysUntil(day: string, now: Date | number = Date.now()): number {
  return Math.round((Date.parse(day) - Date.parse(dhakaDayKey(now))) / 86_400_000);
}

export function toKanbanCard(card: CardSummary): KanbanCardData {
  return {
    id: card.id,
    ref: card.ref,
    title: card.title,
    priority: card.priority,
    dueAt: card.dueOn ? dueOnToIso(card.dueOn) : null,
    done: card.done,
    checklist: card.checklist,
    commentCount: card.commentCount,
    attachmentCount: card.attachmentCount,
    assignees: card.assignees,
    watching: card.watching,
  };
}

export type DueFilter = "any" | "overdue" | "soon" | "none";

export interface BoardFilters {
  search: string;
  /** Person ids; "unassigned" matches cards with nobody on them. */
  assignees: string[];
  priorities: CardPriority[];
  /** Label ids. */
  labels: string[];
  due: DueFilter;
}

/** Reads `?filter=overdue|soon|none` (the Dashboard's Overdue numbers link here). Anything else is "any". */
export function parseDueFilter(raw: string | null): DueFilter {
  return raw === "overdue" || raw === "soon" || raw === "none" ? raw : "any";
}

export const NO_FILTERS: BoardFilters = { search: "", assignees: [], priorities: [], labels: [], due: "any" };

export function hasFilters(f: BoardFilters): boolean {
  return f.search.trim() !== "" || f.assignees.length > 0 || f.priorities.length > 0 || f.labels.length > 0 || f.due !== "any";
}

/** True when the card passes every active filter. Due "soon" means today to 7 days ahead. */
export function matchesFilters(card: CardSummary, f: BoardFilters, now: Date | number = Date.now()): boolean {
  const q = f.search.trim().toLowerCase();
  if (q && !`${card.ref} ${card.title}`.toLowerCase().includes(q)) return false;
  if (f.assignees.length > 0) {
    const ok = f.assignees.some((id) =>
      id === "unassigned" ? card.assignees.length === 0 : card.assignees.some((a) => a.id === id),
    );
    if (!ok) return false;
  }
  if (f.priorities.length > 0 && !f.priorities.includes(card.priority)) return false;
  if (f.labels.length > 0 && !f.labels.some((id) => card.labels.some((l) => l.id === id))) return false;
  if (f.due !== "any") {
    if (f.due === "none") return card.dueOn === null;
    if (!card.dueOn || card.done) return false;
    const days = daysUntil(card.dueOn, now);
    if (f.due === "overdue") return days < 0;
    return days >= 0 && days <= 7;
  }
  return true;
}

/**
 * Moves a card to `index` in `laneId` (counted without the card itself) and
 * returns the new card list, grouped by lane in the lanes' order.
 */
export function moveCardLocal(
  cards: readonly CardSummary[],
  lanes: readonly Lane[],
  cardId: string,
  laneId: string,
  index: number,
): CardSummary[] {
  const moving = cards.find((c) => c.id === cardId);
  const target = lanes.find((l) => l.id === laneId);
  if (!moving || !target) return [...cards];
  const moved: CardSummary = { ...moving, laneId, done: target.done };
  const rest = cards.filter((c) => c.id !== cardId);
  return lanes.flatMap((lane) => {
    const inLane = rest.filter((c) => c.laneId === lane.id);
    if (lane.id !== laneId) return inLane;
    const at = Math.max(0, Math.min(index, inLane.length));
    return [...inLane.slice(0, at), moved, ...inLane.slice(at)];
  });
}

/**
 * Turns a position among the visible (filtered) cards of a lane into a position
 * among all its cards, so moves land in the right place while filters hide some.
 */
export function toFullIndex(
  fullLane: readonly CardSummary[],
  visibleLane: readonly CardSummary[],
  visibleIndex: number,
  movingId: string,
): number {
  const full = fullLane.filter((c) => c.id !== movingId);
  const visible = visibleLane.filter((c) => c.id !== movingId);
  if (visible.length === 0) return full.length;
  if (visibleIndex <= 0) return full.indexOf(visible[0]!);
  if (visibleIndex >= visible.length) return full.indexOf(visible[visible.length - 1]!) + 1;
  return full.indexOf(visible[visibleIndex]!);
}

/** Lanes with the number of cards each shows, for keyboard moves and the Move to menu. */
export function laneRefs(lanes: readonly Lane[], cards: readonly CardSummary[]): KanbanLaneRef[] {
  return lanes.map((l) => ({ id: l.id, name: l.name, count: cards.filter((c) => c.laneId === l.id).length }));
}

/** People from several lists without duplicates, sorted by name. */
export function uniquePeople(lists: ReadonlyArray<readonly PersonRef[]>): PersonRef[] {
  const map = new Map<string, PersonRef>();
  for (const list of lists) for (const p of list) map.set(p.id, p);
  return [...map.values()].sort((a, b) => a.name.localeCompare(b.name));
}
