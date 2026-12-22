"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore, type KeyboardEvent, type PointerEvent, type ReactNode } from "react";
import { usePathname } from "next/navigation";
import { GripHorizontal, Mic, MicOff, Minimize2 } from "lucide-react";
import { cx } from "@big-brain/ui";
import VoiceOrb from "@/components/ui/voice-orb";
import { levelStrength } from "../lib/wave";
import { BUBBLE_SIZE, clampPoint, DEFAULT_FLOAT, FLOAT_KEY, nudge, parseFloatState, type FloatState, type Point } from "../lib/float-position";

/*
 * The meeting card when the sidebar is folded to a rail: free to move around the window (drag the grip, or focus it
 * and use the arrow keys), and it can shrink to a bubble, like a chat head. The bubble moves too and stays where it
 * is dropped. Where it sits is remembered in this browser. The docked card in the full sidebar
 * does not move.
 */

const listeners = new Set<() => void>();
let cached: { raw: string | null; state: FloatState } | null = null;

function read(): FloatState {
  let raw: string | null = null;
  try {
    raw = window.localStorage.getItem(FLOAT_KEY);
  } catch {
    // Storage blocked: the card still moves, it just forgets.
  }
  if (!cached || cached.raw !== raw) cached = { raw, state: parseFloatState(raw) };
  return cached.state;
}

function write(state: FloatState): void {
  try {
    window.localStorage.setItem(FLOAT_KEY, JSON.stringify(state));
  } catch {
    cached = { raw: JSON.stringify(state), state };
  }
  for (const l of listeners) l();
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

function useFloatState(): [FloatState, (next: FloatState) => void] {
  const state = useSyncExternalStore(subscribe, read, () => DEFAULT_FLOAT);
  return [state, write];
}

const view = () => ({ w: window.innerWidth, h: window.innerHeight });

/** A made-up voice level (0 to 100) in syllable-like bursts, for when someone else talks: their level is not measured here. */
const speechLike = () => {
  const t = performance.now() / 1000;
  return Math.max(0, 0.45 + Math.sin(t * 7.3) * 0.35 + Math.sin(t * 3.1 + 1) * 0.25) * 100;
};

export interface FloatingDockProps {
  /** Your microphone's audio node, for the orb to follow your voice's loudness and pitch; null with no microphone. */
  micNode?: () => AudioNode | null;
  /** Spoken name of the room, for the bubble. */
  name: string;
  /** "Connected" and the like, for the bubble's name. */
  stateWord: string;
  muted: boolean;
  /** You are talking now. */
  talking: boolean;
  /** Someone else in the room is talking now. */
  hearing: boolean;
  /** Mute or unmute without opening the card; undefined when you cannot talk. */
  onToggleMute?: () => void;
  /** Your microphone level, 0 to 100, read on every frame while you talk. */
  level: () => number;
  /** The full card. */
  children: ReactNode;
  className?: string;
}

export function FloatingDock({ name, stateWord, muted, talking, hearing, onToggleMute, level, micNode, children, className }: FloatingDockProps) {
  const [float, setFloat] = useFloatState();
  const box = useRef<HTMLDivElement>(null);
  const drag = useRef<{ id: number; start: Point; origin: Point; moved: boolean } | null>(null);
  const [live, setLive] = useState<Point | null>(null);
  const bubble = float.mode === "bubble";
  // Normal speech sits at 20 to 50 on the meter: stretched to the full range so the orb moves with an ordinary voice.
  const voice = useCallback(() => levelStrength(level()) * 100, [level]);

  // Going to another page always shows the orb, not the card, even if the card was opened on the last page. Opening
  // the card from the orb lasts until the next page change.
  const pathname = usePathname();
  useEffect(() => {
    const now = read();
    if (now.mode !== "bubble") write({ ...now, mode: "bubble" });
  }, [pathname]);

  const place = live ?? float.pos;

  const sizeOf = useCallback(() => {
    const r = box.current?.getBoundingClientRect();
    return { w: r?.width ?? (bubble ? BUBBLE_SIZE : 272), h: r?.height ?? (bubble ? BUBBLE_SIZE : 130) };
  }, [bubble]);

  // A saved place can fall outside a smaller window: bring it back in.
  useEffect(() => {
    const fit = () => {
      if (!float.pos) return;
      const next = clampPoint(float.pos, sizeOf(), view());
      if (next.x !== float.pos.x || next.y !== float.pos.y) setFloat({ ...float, pos: next });
    };
    fit();
    window.addEventListener("resize", fit);
    return () => window.removeEventListener("resize", fit);
  }, [float, setFloat, sizeOf]);

  const down = (event: PointerEvent<HTMLElement>) => {
    if (event.button !== 0 || !box.current) return;
    const r = box.current.getBoundingClientRect();
    drag.current = { id: event.pointerId, start: { x: event.clientX, y: event.clientY }, origin: { x: r.left, y: r.top }, moved: false };
    event.currentTarget.setPointerCapture(event.pointerId);
  };
  const move = (event: PointerEvent<HTMLElement>) => {
    const d = drag.current;
    if (!d || d.id !== event.pointerId) return;
    const dx = event.clientX - d.start.x;
    const dy = event.clientY - d.start.y;
    if (!d.moved && Math.hypot(dx, dy) < 4) return;
    d.moved = true;
    setLive(clampPoint({ x: d.origin.x + dx, y: d.origin.y + dy }, sizeOf(), view()));
  };
  const up = (event: PointerEvent<HTMLElement>) => {
    const d = drag.current;
    drag.current = null;
    if (!d || d.id !== event.pointerId) return;
    // It stays where it is dropped (kept inside the window while dragging).
    if (d.moved && live) setFloat({ ...float, pos: live });
    setLive(null);
    // A click that did not move the bubble opens the card again (handled by onClick through `moved`).
    if (d.moved) suppressClick.current = true;
  };
  const suppressClick = useRef(false);

  const onKeys = (event: KeyboardEvent<HTMLElement>) => {
    if (event.key === "Home") {
      event.preventDefault();
      setFloat({ ...float, pos: null });
      return;
    }
    const r = box.current?.getBoundingClientRect();
    if (!r) return;
    const next = nudge(float.pos ?? { x: r.left, y: r.top }, event.key, event.shiftKey);
    if (!next) return;
    event.preventDefault();
    setFloat({ ...float, pos: clampPoint(next, sizeOf(), view()) });
  };

  const style = place ? { left: place.x, top: place.y, bottom: "auto" } : undefined;
  // Geometry also inline, so the bubble stays a circle even if the theme stylesheet is an old copy.
  const bubbleStyle = { width: BUBBLE_SIZE, height: BUBBLE_SIZE, padding: 0, gap: 0, borderRadius: "50%", overflow: "visible" as const, ...style };

  if (bubble) {
    return (
      <div ref={box} className={cx("bb-vc-dock bb-vc-dock--floating bb-vc-bubble hidden md:flex", live && "is-dragging", talking && "is-talking", hearing && "is-hearing", muted && "is-muted", className)} style={bubbleStyle} role="region" aria-label="Voice connection">
        <button
          type="button"
          className="bb-vc-bubble__btn"
          aria-label={`${stateWord}, ${name}${talking ? ", you are talking" : hearing ? ", someone is talking" : ""}. Expand the meeting card. Drag to move it, or use the arrow keys.`}
          title="Expand meeting"
          onPointerDown={down}
          onPointerMove={move}
          onPointerUp={up}
          onPointerCancel={up}
          onKeyDown={onKeys}
          onClick={() => {
            if (suppressClick.current) {
              suppressClick.current = false;
              return;
            }
            setFloat({ ...float, mode: "card" });
          }}
        >
          {/* The voice orb, in the theme's primary colour: speaks with your voice, listens when someone else talks. */}
          <span className="bb-vc-bubble__orb" aria-hidden>
            <VoiceOrb state={talking || hearing ? "speaking" : "idle"} level={talking ? voice : hearing ? speechLike : undefined} source={talking ? micNode : undefined} particles={12000} solid />
          </span>
        </button>
        {/* Outside the main button (a button cannot hold a button): mute or unmute without opening the card. */}
        <button
          type="button"
          className={cx("bb-vc-bubble__mic", muted && "is-muted")}
          aria-pressed={muted}
          aria-label={muted ? "Unmute microphone" : "Mute microphone"}
          title={muted ? "Unmute" : "Mute"}
          onClick={onToggleMute}
        >
          {muted ? <MicOff className="bb-ico" aria-hidden /> : <Mic className="bb-ico" aria-hidden />}
        </button>
      </div>
    );
  }

  return (
    <div ref={box} className={cx("bb-vc-dock bb-vc-dock--floating hidden md:flex", live && "is-dragging", className)} style={style} role="region" aria-label="Voice connection">
      <div className="bb-vc-dock__bar">
        <button
          type="button"
          className="bb-vc-dock__grip"
          aria-label="Move the meeting card. Drag it, or use the arrow keys. Home puts it back."
          title="Drag to move"
          onPointerDown={down}
          onPointerMove={move}
          onPointerUp={up}
          onPointerCancel={up}
          onKeyDown={onKeys}
        >
          <GripHorizontal className="bb-ico" aria-hidden />
        </button>
        <button type="button" className="bb-vc-dock__min" aria-label="Minimize to a bubble" title="Minimize" onClick={() => setFloat({ ...float, mode: "bubble" })}>
          <Minimize2 className="bb-ico" aria-hidden />
        </button>
      </div>
      {children}
    </div>
  );
}
