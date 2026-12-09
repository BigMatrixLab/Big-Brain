"use client";

import { useEffect, useRef, useState, type CSSProperties } from "react";
import { LayoutGrid, Users } from "lucide-react";
import { cx } from "@big-brain/ui";
import { FAN_FOLDED, fanSlot } from "../lib/fan";
import { cardKey, type RoomPerson, type RoomStream } from "../lib/people";
import { PersonCard } from "./person-card";
import { cardsFor, useCardTrack, useStreamTrack } from "./room-stage";
import { useVoice } from "./voice-provider";

/*
 * Everyone else while a share is watched: a MacBook-style notch on the stage's right edge shows how many are in
 * the meeting (a red dot when another share is live). Opening it fans their cards out of the edge as holograms on
 * a tilted, curved arc; scroll, drag or the arrow keys turn it, about five are in full view and the rest fade along
 * the curve. A share in a card is watched by clicking it. Escape or a click beside the arc folds it away.
 */
export function PeopleNotch({ people, streams, skip }: { people: RoomPerson[]; streams: RoomStream[]; skip: readonly string[] }) {
  const { engine } = useVoice();
  const [open, setOpen] = useState(false);
  const cards = cardsFor(people, streams, skip);
  const anotherLive = cards.some((c) => c.share);
  const notch = useRef<HTMLButtonElement>(null);
  const close = () => {
    setOpen(false);
    notch.current?.focus();
  };
  return (
    <div className={cx("bb-vc-nook", open && "is-open")}>
      {open ? <div className="bb-vc-fanscrim" aria-hidden onClick={close} /> : null}
      <PersonFan cards={cards} open={open} onClose={close} onWatch={(deviceId) => (setOpen(false), engine.watch(deviceId))} />
      {open ? (
        <button type="button" className="bb-vc-fan__back" onClick={() => engine.unwatch()}>
          <LayoutGrid className="bb-ico" aria-hidden />
          Back to grid
        </button>
      ) : null}
      <button
        ref={notch}
        type="button"
        className="bb-vc-notch"
        aria-expanded={open}
        aria-label={open ? "Fold everyone away" : `Everyone in the meeting, ${people.length}`}
        title={open ? "Fold away" : "Everyone in the meeting"}
        onClick={() => (open ? close() : setOpen(true))}
      >
        {anotherLive ? <span className="bb-vc-notch__dot" aria-hidden /> : null}
        <Users className="bb-ico" aria-hidden />
        <b aria-hidden>{people.length}</b>
      </button>
    </div>
  );
}

function PersonFan({
  cards,
  open,
  onClose,
  onWatch,
}: {
  cards: ReturnType<typeof cardsFor>;
  open: boolean;
  onClose: () => void;
  onWatch: (deviceId: string) => void;
}) {
  const trackOf = useCardTrack();
  const streamTrack = useStreamTrack();
  // The middle card in front, so the arc opens both ways.
  const [center, setCenter] = useState(() => Math.floor((cards.length - 1) / 2));
  const [dragging, setDragging] = useState(false);
  const drag = useRef<{ y: number; start: number; moved: boolean } | null>(null);
  const wheel = useRef(0);
  const list = useRef<HTMLUListElement>(null);
  const max = Math.max(0, cards.length - 1);
  const clamp = (v: number) => Math.min(max, Math.max(0, v));

  useEffect(() => {
    if (center > max) setCenter(max);
  }, [center, max]);
  useEffect(() => {
    if (open) list.current?.focus();
  }, [open]);

  if (cards.length === 0) return null;
  return (
    <ul
      ref={list}
      className={cx("bb-vc-fan", dragging && "is-drag", open && "is-open")}
      aria-label="Everyone in the meeting"
      aria-hidden={!open}
      tabIndex={open ? 0 : -1}
      onKeyDown={(e) => {
        if (e.key === "ArrowDown" || e.key === "ArrowRight") setCenter((c) => clamp(Math.round(c) + 1));
        else if (e.key === "ArrowUp" || e.key === "ArrowLeft") setCenter((c) => clamp(Math.round(c) - 1));
        else if (e.key === "Escape") onClose();
        else return;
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
        drag.current = { y: e.clientY, start: center, moved: false };
      }}
      onPointerMove={(e) => {
        const d = drag.current;
        if (!d) return;
        if (!d.moved && Math.abs(e.clientY - d.y) < 6) return;
        d.moved = true;
        setDragging(true);
        setCenter(clamp(d.start - (e.clientY - d.y) / 118));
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
      {cards.map(({ p, share }, i) => {
        const slot = fanSlot(i, center);
        const style: CSSProperties = open
          ? { transform: slot.transform, opacity: slot.opacity, zIndex: slot.zIndex, transitionDelay: `${Math.min(6, i) * 28}ms` }
          : { transform: FAN_FOLDED, opacity: 0, zIndex: slot.zIndex };
        const hidden = !open || !slot.visible;
        return (
          <li key={cardKey(p)} style={style} aria-hidden={hidden || undefined}>
            <PersonCard
              p={p}
              size="fan"
              track={hidden ? null : trackOf(p)}
              tabIndex={hidden ? -1 : 0}
              share={share && !hidden ? { track: streamTrack(share), local: share.local, onWatch: () => !drag.current?.moved && onWatch(share.deviceId) } : undefined}
            />
          </li>
        );
      })}
      {open ? (
        <span className="bb-vc-fan__count" aria-live="polite">
          {Math.round(center) + 1} of {cards.length}
        </span>
      ) : null}
    </ul>
  );
}
