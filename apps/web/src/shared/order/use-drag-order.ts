"use client";

import { useState, type DragEvent } from "react";
import { moveBeside } from "@big-brain/shared";
import { dragCard } from "./drag-card";

type Side = "before" | "after";

interface DragOrderOptions {
  /** Names the list, so a drag from another list is ignored. */
  list: string;
  /** The items on screen, in order. */
  ids: readonly string[];
  onReorder: (ids: string[]) => void;
  /** Where the items follow each other: down a list, or across a grid. */
  axis?: "x" | "y";
  /** Off while the order on screen is not the person's own. */
  enabled?: boolean;
}

/**
 * Drag an item to another place in its list. Spread `itemProps(id, name)` on each item. A line shows where it would
 * land (`data-drop`, component-overrides.css); nothing moves or grows meanwhile. A menu with Move up and Move down
 * must do the same (order-menu.ts): dragging is for a mouse.
 */
export function useDragOrder({ list, ids, onReorder, axis = "y", enabled = true }: DragOrderOptions) {
  const type = `application/x-bb-order-${list}`;
  const [dragged, setDragged] = useState<string | null>(null);
  const [target, setTarget] = useState<{ id: string; side: Side } | null>(null);

  /** The new order if it were dropped here, or null when nothing would change. */
  const landing = (id: string, side: Side) => {
    const next = dragged ? moveBeside(ids, dragged, id, side) : [];
    return next.length > 0 && next.some((x, i) => x !== ids[i]) ? next : null;
  };
  const sideAt = (event: DragEvent<HTMLElement>): Side => {
    const box = event.currentTarget.getBoundingClientRect();
    const past = axis === "x" ? event.clientX > box.left + box.width / 2 : event.clientY > box.top + box.height / 2;
    return past ? "after" : "before";
  };
  const end = () => {
    setDragged(null);
    setTarget(null);
  };

  const itemProps = (id: string, name: string) =>
    enabled
      ? {
          draggable: true,
          "data-drop": target?.id === id ? `${axis}-${target.side}` : undefined,
          "data-dragged": dragged === id ? "" : undefined,
          onDragStart: (event: DragEvent<HTMLElement>) => {
            event.dataTransfer.setData(type, id);
            event.dataTransfer.effectAllowed = "move";
            dragCard(event, name);
            // After the drag has begun: Chrome cancels it when the page changes in this event.
            window.setTimeout(() => setDragged(id));
          },
          onDragEnd: end,
          onDragOver: (event: DragEvent<HTMLElement>) => {
            if (!dragged || !event.dataTransfer.types.includes(type)) return;
            event.preventDefault();
            event.dataTransfer.dropEffect = "move";
            const side = sideAt(event);
            const next = landing(id, side) ? { id, side } : null;
            if (next?.id !== target?.id || next?.side !== target?.side) setTarget(next);
          },
          onDrop: (event: DragEvent<HTMLElement>) => {
            if (!dragged || !event.dataTransfer.types.includes(type)) return;
            event.preventDefault();
            const next = landing(id, sideAt(event));
            end();
            if (next) onReorder(next);
          },
        }
      : {};

  return { itemProps, dragging: dragged !== null };
}
