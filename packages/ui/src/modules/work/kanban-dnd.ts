import { useSyncExternalStore } from "react";

/**
 * Board-wide drag state shared by every KanbanCard and KanbanLane on the page.
 * A card picked up with the keyboard can change lanes (and so remount), so the
 * state lives outside React and the card re-focuses itself after each move.
 */
export interface KanbanDragState {
  cardId: string;
  /** "keyboard" for Space pick-up, "pointer" for native drag and drop. */
  via: "keyboard" | "pointer";
  /** Where it started, so Escape can put it back. */
  fromLaneId: string;
  fromIndex: number;
}

let state: KanbanDragState | null = null;
const listeners = new Set<() => void>();

export const kanbanDrag = {
  get: (): KanbanDragState | null => state,
  set(next: KanbanDragState | null) {
    state = next;
    listeners.forEach((listener) => listener());
  },
  subscribe(listener: () => void) {
    listeners.add(listener);
    return () => listeners.delete(listener);
  },
};

export function useKanbanDrag(): KanbanDragState | null {
  return useSyncExternalStore(kanbanDrag.subscribe, kanbanDrag.get, () => null);
}

/** MIME type on the drag payload, so lanes ignore files and text dragged from elsewhere. */
export const KANBAN_CARD_MIME = "application/x-bb-card";

let region: HTMLElement | null = null;

/** Reads a sentence to screen readers through one shared assertive live region. */
export function announce(message: string) {
  if (typeof document === "undefined") return;
  if (!region || !region.isConnected) {
    region = document.createElement("div");
    region.className = "bb-sr";
    region.setAttribute("aria-live", "assertive");
    region.setAttribute("aria-atomic", "true");
    document.body.appendChild(region);
  }
  // Clear first so the same sentence twice is still read.
  region.textContent = "";
  const target = region;
  window.setTimeout(() => {
    target.textContent = message;
  }, 30);
}

let focusRequest: string | null = null;

/** Asks the card with this id to take focus when it next renders (after it moves lanes and remounts). */
export function requestCardFocus(cardId: string) {
  focusRequest = cardId;
}

/** True once for the card that focus was requested for. */
export function takeCardFocusRequest(cardId: string): boolean {
  if (focusRequest !== cardId) return false;
  focusRequest = null;
  return true;
}
