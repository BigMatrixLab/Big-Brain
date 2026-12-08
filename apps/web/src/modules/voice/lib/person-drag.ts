"use client";

import { useState, type DragEvent } from "react";
import { useToast } from "@big-brain/ui";
import { api } from "@/shared/api/client";

/*
 * Admins and Superadmins move people between meeting rooms by dragging: a person from the sidebar list under a
 * room, or their card in the meeting, onto another room in the sidebar. The server checks they may moderate both
 * rooms, moves every device of the person and saves it to the audit log.
 */

const TYPE = "application/x-bb-voice-person";

export interface PersonDrag {
  userId: string;
  name: string;
  fromRoomId: string;
}

/** Only Admins and Superadmins see the drag; the server is the check that counts. */
export function canMovePeople(level: string | undefined): boolean {
  return level === "admin" || level === "superadmin";
}

export function isPersonDrag(dt: DataTransfer | null): boolean {
  return !!dt && [...dt.types].includes(TYPE);
}

/** Props that make a person draggable. Stops the drag reaching the room row around it (which reorders rooms). */
export function personDragProps(enabled: boolean, drag: PersonDrag) {
  if (!enabled) return {};
  return {
    draggable: true,
    title: `Drag ${drag.name} onto another meeting room to move them`,
    onDragStart: (e: DragEvent) => {
      e.stopPropagation();
      e.dataTransfer.setData(TYPE, JSON.stringify(drag));
      e.dataTransfer.setData("text/plain", drag.name);
      e.dataTransfer.effectAllowed = "move";
    },
  };
}

function readDrag(dt: DataTransfer): PersonDrag | null {
  try {
    const v = JSON.parse(dt.getData(TYPE)) as PersonDrag;
    return v && typeof v.userId === "string" && typeof v.fromRoomId === "string" ? v : null;
  } catch {
    return null;
  }
}

/** A meeting room that takes a dragged person: moves them here, says so, and shows where it would land. */
export function usePersonDrop(toRoomId: string, toName: string, enabled: boolean) {
  const { toast } = useToast();
  const [over, setOver] = useState(false);
  if (!enabled) return { over: false, props: {} };
  return {
    over,
    props: {
      onDragOver: (e: DragEvent) => {
        if (!isPersonDrag(e.dataTransfer)) return;
        e.preventDefault();
        e.stopPropagation();
        e.dataTransfer.dropEffect = "move";
        setOver(true);
      },
      onDragLeave: () => setOver(false),
      onDrop: (e: DragEvent) => {
        setOver(false);
        if (!isPersonDrag(e.dataTransfer)) return;
        e.preventDefault();
        e.stopPropagation();
        const drag = readDrag(e.dataTransfer);
        if (!drag || drag.fromRoomId === toRoomId) return;
        api.voice
          .moderate(drag.fromRoomId, "move", drag.userId, toRoomId)
          .then(() => toast({ title: `${drag.name} moved to ${toName}`, description: "Saved to the audit log." }))
          .catch((err: unknown) => toast({ tone: "danger", title: `Could not move ${drag.name}`, description: err instanceof Error ? err.message : undefined }));
      },
    },
  };
}
