import { useEffect, useState, type CSSProperties, type DragEvent, type ReactNode } from "react";
import { KANBAN_LANE_MIME } from "./kanban-lane";

/**
 * Lets the lanes on a board be dragged by their headers. While a lane is dragged it fades in
 * place and a gap as wide as the lane opens where it would land; on drop it settles in.
 * Spread `rowProps` on the lane row, spread `laneProps(id)` on each KanbanLane, and pass the
 * row's children through `withGap`. The row's direct children must carry `data-lane-id`
 * (KanbanLane does). Styles: .bb-lanedrop, .bb-lane--dragging, .bb-lane--landed.
 */
export function useLaneReorder({ laneIds, onReorder, enabled = true }: { laneIds: readonly string[]; onReorder: (laneId: string, toIndex: number) => void; enabled?: boolean }) {
  const [drag, setDrag] = useState<{ id: string; width: number } | null>(null);
  const [slot, setSlot] = useState<number | null>(null);
  const [landed, setLanded] = useState<string | null>(null);

  useEffect(() => {
    if (!landed) return;
    const timer = window.setTimeout(() => setLanded(null), 700);
    return () => window.clearTimeout(timer);
  }, [landed]);

  // After the timer that starts the drag state, so a very short drag never leaves the board mid-drag.
  const end = () =>
    window.setTimeout(() => {
      setDrag(null);
      setSlot(null);
    }, 0);

  const isLaneDrag = (event: DragEvent) => drag !== null && event.dataTransfer.types.includes(KANBAN_LANE_MIME);

  /** The landing index among the other lanes: how many of their centres lie left of the pointer. */
  const slotAt = (row: HTMLElement, clientX: number) =>
    Array.from(row.querySelectorAll<HTMLElement>(":scope > [data-lane-id]")).filter((el) => {
      if (el.dataset.laneId === drag?.id) return false;
      const r = el.getBoundingClientRect();
      return clientX > r.left + r.width / 2;
    }).length;

  const onDragOver = (event: DragEvent<HTMLElement>) => {
    if (!isLaneDrag(event)) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = "move";
    const next = slotAt(event.currentTarget, event.clientX);
    if (next !== slot) setSlot(next);
  };

  const onDrop = (event: DragEvent<HTMLElement>) => {
    if (!isLaneDrag(event) || !drag) return;
    event.preventDefault();
    const to = slotAt(event.currentTarget, event.clientX);
    const from = laneIds.indexOf(drag.id);
    const id = drag.id;
    end();
    if (from < 0 || to === from) return;
    onReorder(id, to);
    setLanded(id);
  };

  const rowProps = enabled ? { onDragOver, onDragEnter: onDragOver, onDrop } : {};

  const laneProps = (id: string) =>
    enabled
      ? {
          // After the browser has taken the drag image: changing the row during dragstart can cancel the drag.
          onLaneDragStart: (laneId: string, width: number) => window.setTimeout(() => setDrag({ id: laneId, width }), 0),
          onLaneDragEnd: end,
          laneDragging: drag?.id === id,
          laneLanded: landed === id,
        }
      : { laneLanded: landed === id };

  /** The row's lanes, with the gap where the dragged lane would land. No gap where it already is. */
  const withGap = (lanes: { id: string; node: ReactNode }[]): ReactNode[] => {
    const from = drag ? laneIds.indexOf(drag.id) : -1;
    if (!drag || slot === null || slot === from) return lanes.map((l) => l.node);
    const gap = <div key="lane-gap" className="bb-lanedrop" style={{ "--w": `${drag.width}px` } as CSSProperties} aria-hidden />;
    const out: ReactNode[] = [];
    let index = 0;
    for (const lane of lanes) {
      const isDragged = lane.id === drag.id;
      if (!isDragged && index === slot) out.push(gap);
      if (!isDragged) index += 1;
      out.push(lane.node);
    }
    if (slot >= index) out.push(gap);
    return out;
  };

  return { rowProps, laneProps, withGap };
}
