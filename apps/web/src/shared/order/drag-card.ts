import type { DragEvent } from "react";

/** What follows the pointer in a drag: a small card with these words, instead of a picture of the whole row. */
export function dragCard(event: DragEvent, words: string): void {
  const card = document.createElement("div");
  card.className = "type-ui fixed -top-24 left-0 rounded-control border border-solid border-accent bg-surface-raised px-3 py-2 font-semibold text-text";
  card.textContent = words;
  document.body.append(card);
  event.dataTransfer.setDragImage(card, -12, -8);
  window.setTimeout(() => card.remove());
}
