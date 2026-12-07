"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { rollDigits } from "../display/rolling-number";
import { FloatingTip } from "../overlays/floating-tip";

/** How long a tooltip waits after the pointer leaves a mark, so crossing the gap to the next one keeps it (it glides). */
const LEAVE_MS = 240;

export interface MarkTip<K> {
  /** The mark under the pointer or focus, or null. */
  active: K | null;
  /** Spread on a mark: hover and focus show the tooltip for `key`, anchored to that mark. */
  bind: (key: K) => {
    onMouseEnter: (event: { currentTarget: Element }) => void;
    onMouseLeave: () => void;
    onFocus: (event: { currentTarget: Element }) => void;
    onBlur: () => void;
  };
  anchor: Element | null;
  /** For marks that point the tooltip somewhere else (an arc's midpoint): show `key` at `anchor`. */
  show: (key: K, anchor: Element) => void;
  hide: () => void;
}

/**
 * Hover and focus for chart marks (bars, segments, rows, rings). The tooltip's content is worked out at render from
 * `active`, so it shows live values; leaving a mark waits a moment, so sliding to the next keeps one tooltip open
 * and its numbers roll from one value to the next.
 */
export function useMarkTip<K>(): MarkTip<K> {
  const [state, setState] = useState<{ key: K; anchor: Element } | null>(null);
  const timer = useRef(0);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  const show = useCallback((key: K, anchor: Element) => {
    window.clearTimeout(timer.current);
    setState((s) => (s && s.key === key && s.anchor === anchor ? s : { key, anchor }));
  }, []);
  const hide = useCallback(() => {
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setState(null), LEAVE_MS);
  }, []);
  const bind = (key: K) => ({
    onMouseEnter: (event: { currentTarget: Element }) => show(key, event.currentTarget),
    onMouseLeave: hide,
    onFocus: (event: { currentTarget: Element }) => show(key, event.currentTarget),
    onBlur: hide,
  });
  return { active: state ? state.key : null, anchor: state?.anchor ?? null, bind, show, hide };
}

/**
 * The chart tooltip: a title and its figures, drawn on the top layer (no card clips it). Every number in it rolls,
 * so moving from one mark to the next rolls the figures to the new values. Hidden from screen readers: the mark
 * itself carries the same words.
 */
export function MarkTooltip({ anchor, placement, children }: { anchor: Element | null; placement?: "below" | "above"; children: ReactNode }) {
  return (
    <FloatingTip anchor={anchor} placement={placement} glide ariaHidden className="bb-charttip pointer-events-none whitespace-nowrap">
      {rollDigits(children)}
    </FloatingTip>
  );
}

/**
 * A tooltip's usual content: the mark's name, then its figure, with an optional second line. Its numbers roll
 * (MarkTooltip does not reach inside components), so moving to the next mark rolls them to the new values.
 */
export function TipBody({ title, value, note }: { title: ReactNode; value: ReactNode; note?: ReactNode }) {
  return (
    <span className="bb-tipbody">
      <span className="bb-tipbody__title">{rollDigits(title)}</span>
      <span className="bb-tipbody__value">{rollDigits(value)}</span>
      {note ? <span className="bb-tipbody__note">{rollDigits(note)}</span> : null}
    </span>
  );
}

/**
 * Split bar widths while one part is hovered, in percent: the hovered part takes an extra 18% of the room the others
 * hold and they give it up in proportion, so it widens while the rest close up (each theme animates the width).
 * With nothing hovered, every part keeps its real share.
 */
export function splitWidths(values: readonly number[], hovered: number | null): number[] {
  const clean = values.map((v) => Math.max(0, v));
  const total = clean.reduce((a, b) => a + b, 0) || 1;
  const shares = clean.map((v) => v / total);
  const h = hovered === null ? -1 : hovered;
  const on = shares[h];
  if (on === undefined || on <= 0 || on >= 1) return shares.map((s) => s * 100);
  const grown = on + (1 - on) * 0.18;
  const rest = (1 - grown) / (1 - on);
  return shares.map((s, i) => (i === h ? grown : s * rest) * 100);
}
