import { useState, type DragEvent } from "react";

const DRAG_TYPE = "application/x-bb-repositories";

export function startRepositoryDrag(event: DragEvent, ids: readonly string[], name: string): void {
  event.dataTransfer.setData(DRAG_TYPE, JSON.stringify(ids));
  event.dataTransfer.effectAllowed = "move";
  // What follows the pointer: the name and how many come along, instead of a picture of the whole row.
  const card = document.createElement("div");
  card.className = "type-ui fixed -top-24 left-0 rounded-control border border-solid border-accent bg-surface-raised px-3 py-2 font-semibold text-text";
  card.textContent = ids.length > 1 ? `${name} +${ids.length - 1}` : name;
  document.body.append(card);
  event.dataTransfer.setDragImage(card, -12, -8);
  window.setTimeout(() => card.remove());
}

/** Props that make an element accept dragged repositories, and whether some are over it now. */
export function useRepositoryDrop(onDrop: (ids: string[]) => void) {
  const [over, setOver] = useState(false);
  return {
    over,
    props: {
      onDragOver: (event: DragEvent) => {
        if (!event.dataTransfer.types.includes(DRAG_TYPE)) return;
        event.preventDefault();
        event.dataTransfer.dropEffect = "move";
        setOver(true);
      },
      onDragLeave: (event: DragEvent) => {
        // Moving over a child is not leaving.
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setOver(false);
      },
      onDrop: (event: DragEvent) => {
        setOver(false);
        const raw = event.dataTransfer.getData(DRAG_TYPE);
        if (!raw) return;
        event.preventDefault();
        onDrop(JSON.parse(raw) as string[]);
      },
    },
  };
}
