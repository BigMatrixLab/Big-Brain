/*
 * Where the floating meeting card (and its bubble) sits. Pure helpers, so the clamping and snapping are unit tested.
 * Used when the sidebar is folded to a rail: the card is then free to move around the window.
 */

export interface Point {
  x: number;
  y: number;
}
export interface Size {
  w: number;
  h: number;
}

/** Gap kept between the card and the window edge. */
export const FLOAT_MARGIN = 8;
/** Width and height of the minimized bubble. */
export const BUBBLE_SIZE = 64;
/** How far one arrow key moves the card, and with Shift. */
export const KEY_STEP = 16;
export const KEY_STEP_BIG = 64;

export type FloatMode = "card" | "bubble";

export interface FloatState {
  mode: FloatMode;
  /** Left and top in pixels, or null for the default place (bottom left, beside the rail). */
  pos: Point | null;
}

/** Away from the meeting page the call shows as the orb first; a click on it opens the card. */
export const DEFAULT_FLOAT: FloatState = { mode: "bubble", pos: null };

const clamp = (value: number, min: number, max: number) => Math.min(Math.max(value, min), Math.max(min, max));

/** Keeps the whole box inside the window. A box bigger than the window sits at the margin. */
export function clampPoint(p: Point, size: Size, view: Size, margin = FLOAT_MARGIN): Point {
  return {
    x: clamp(p.x, margin, view.w - size.w - margin),
    y: clamp(p.y, margin, view.h - size.h - margin),
  };
}

/** Moves by an arrow key; null for any other key. */
export function nudge(p: Point, key: string, big: boolean): Point | null {
  const step = big ? KEY_STEP_BIG : KEY_STEP;
  if (key === "ArrowLeft") return { x: p.x - step, y: p.y };
  if (key === "ArrowRight") return { x: p.x + step, y: p.y };
  if (key === "ArrowUp") return { x: p.x, y: p.y - step };
  if (key === "ArrowDown") return { x: p.x, y: p.y + step };
  return null;
}

export const FLOAT_KEY = "bb:voice-float";

export function parseFloatState(raw: string | null | undefined): FloatState {
  if (!raw) return DEFAULT_FLOAT;
  try {
    const data = JSON.parse(raw) as { mode?: unknown; pos?: { x?: unknown; y?: unknown } | null };
    const mode: FloatMode = data.mode === "card" ? "card" : "bubble";
    const pos = data.pos && Number.isFinite(data.pos.x) && Number.isFinite(data.pos.y) ? { x: Number(data.pos.x), y: Number(data.pos.y) } : null;
    return { mode, pos };
  } catch {
    return DEFAULT_FLOAT;
  }
}
