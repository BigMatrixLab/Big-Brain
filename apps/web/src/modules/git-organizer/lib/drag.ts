import { useState, type DragEvent } from "react";
import { dragCard } from "@/shared/order/drag-card";

const DRAG_TYPE = "application/x-bb-repositories";

export function startRepositoryDrag(event: DragEvent, ids: readonly string[], name: string): void {
  event.dataTransfer.setData(DRAG_TYPE, JSON.stringify(ids));
  event.dataTransfer.effectAllowed = "move";
  dragCard(event, ids.length > 1 ? `${name} +${ids.length - 1}` : name);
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
