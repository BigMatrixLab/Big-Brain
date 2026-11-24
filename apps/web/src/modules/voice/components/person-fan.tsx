"use client";

import { useEffect, useRef, useState, type CSSProperties } from "react";
import type { RoomPerson } from "../lib/people";
import { fanSlot } from "../lib/fan";
import { PersonCard } from "./person-card";

/*
 * Everyone else while watching (decision V3, owner reference 1): person cards on
 * a tilted, curved arc that flies out of the right edge. Scroll, drag or the
 * arrow keys turn the arc; about five cards are in full view and the rest fade
 * along the curve. With reduced motion the cards only fade (CSS).
 */

export function PersonFan({
  people,
  tracks,
  open,
  onPick,
  onClose,
}: {
  people: RoomPerson[];
  tracks: (p: RoomPerson) => MediaStreamTrack | null;
  open: boolean;
  onPick: (p: RoomPerson) => void;
  onClose: () => void;
}) {
  // Start with the middle card in front, so the arc opens both ways.
  const [center, setCenter] = useState(() => Math.floor((people.length - 1) / 2));
  const [dragging, setDragging] = useState(false);
  const drag = useRef<{ y: number; start: number } | null>(null);
  const wheel = useRef(0);
  const max = Math.max(0, people.length - 1);
  const clamp = (v: number) => Math.min(max, Math.max(0, v));

  useEffect(() => {
    if (center > max) setCenter(max);
  }, [center, max]);

  if (people.length === 0) return null;
  return (
    <div
      className={`bb-vc-fan${dragging ? " is-drag" : ""}${open ? " is-open" : ""}`}
      role="group"
      aria-label="Everyone else in the room"
      aria-hidden={!open}
      tabIndex={open ? 0 : -1}
      onKeyDown={(e) => {
        if (e.key === "ArrowDown" || e.key === "ArrowRight") setCenter((c) => clamp(Math.round(c) + 1));
        else if (e.key === "ArrowUp" || e.key === "ArrowLeft") setCenter((c) => clamp(Math.round(c) - 1));
        else if (e.key === "Escape") onClose();
        else if (e.key === "Enter") {
          const p = people[Math.round(center)];
          if (p) onPick(p);
        } else return;
        e.preventDefault();
        e.stopPropagation();
      }}
      onWheel={(e) => {
        wheel.current += e.deltaY;
        if (Math.abs(wheel.current) < 40) return;
        setCenter((c) => clamp(Math.round(c) + Math.sign(wheel.current)));
        wheel.current = 0;
      }}
      onPointerDown={(e) => {
        drag.current = { y: e.clientY, start: center };
        setDragging(true);
      }}
      onPointerMove={(e) => {
        if (!drag.current) return;
        setCenter(clamp(drag.current.start - (e.clientY - drag.current.y) / 118));
      }}
      onPointerUp={() => {
        drag.current = null;
        setDragging(false);
        setCenter((c) => clamp(Math.round(c)));
      }}
      onPointerCancel={() => {
        drag.current = null;
        setDragging(false);
      }}
    >
      {people.map((p, i) => {
        const slot = fanSlot(i, center);
        const style: CSSProperties = open ? { transform: slot.transform, opacity: slot.opacity, zIndex: slot.zIndex } : { transform: "translate3d(320px, 0, 0) rotateY(-60deg)", opacity: 0, zIndex: slot.zIndex };
        const hidden = !open || !slot.visible;
        return (
          <PersonCard
            key={p.person.id}
            p={p}
            size="fan"
            track={hidden ? null : tracks(p)}
            style={style}
            hidden={hidden}
            tabIndex={hidden ? -1 : 0}
            action={p.liveDevice ? "Watch" : p.cameraDevice ? "Show" : undefined}
            onAction={() => onPick(p)}
            onOpen={() => onPick(p)}
          />
        );
      })}
      <span className="bb-vc-fan__count" aria-live="polite">
        {Math.round(center) + 1} of {people.length}
      </span>
    </div>
  );
}
