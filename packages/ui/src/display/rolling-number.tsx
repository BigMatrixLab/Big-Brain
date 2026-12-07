"use client";

import { Fragment, cloneElement, isValidElement, useEffect, useState, type CSSProperties, type ReactElement, type ReactNode } from "react";
import { cx } from "../lib/cx";

export interface RollingNumberProps {
  /** The text to show, already formatted: "৳74.3 lakh", "67%", "12", "2:32". Only its digits roll. */
  value: string | number;
  /**
   * Names the figure on this page ("Total spent"), so it rolls from its last value even when its card is rebuilt
   * (a skeleton while the data reloads, then a fresh card). Without it, a fresh number spins in from below.
   */
  id?: string;
  className?: string;
}

const DIGITS = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9] as const;
/** How many digits a number spins through when it first appears (more than a full turn), landing on its value. */
const SPIN_IN = 12;
/** The wheel's laps: the ten glyphs round the digit, and a second ten above them for the spin in. */
const LAPS = [0, 1] as const;

/**
 * Where glyph `glyph` sits, in rows, when `digit` shows: the shortest way round a wheel of ten, from -5 to 4.
 * With 2 showing, 1 is one row up and 3 one row down; 9, 8 and 7 wrap round above 0.
 */
export function wheelOffset(glyph: number, digit: number): number {
  return ((((glyph - digit) % 10) + 15) % 10) - 5;
}

interface Spin {
  digit: number;
  /** Where the wheel starts, in rows; it then rolls to 0. Positive rolls the digits up (counting up). */
  from: number;
  /** Changes count, so each one restarts the roll (two animation names in turn). 0: still, nothing to roll. */
  turn: number;
  /** The first roll of a new column (spinning in), which takes longer. */
  first: boolean;
}

/**
 * One digit's column: a wheel of the ten glyphs, clipped to one row. The glyphs sit round the wheel from the digit
 * showing; to change, the whole wheel starts where the old digit was and rolls to the new one, so every digit in
 * between passes the window, the shortest way round (7 to 4 shows 6 and 5; 9 to 0 is one step). A new column spins
 * in through `SPIN_IN` digits, the later columns a little longer, like an odometer settling. The glyphs are drawn
 * by CSS from data-g, so the column adds no text to the page.
 */
function DigitColumn({ digit, index, spinIn }: { digit: number; index: number; spinIn: boolean }) {
  const [spin, setSpin] = useState<Spin>(() => ({ digit, from: spinIn ? SPIN_IN : 0, turn: spinIn ? 1 : 0, first: spinIn }));
  if (spin.digit !== digit) {
    setSpin({ digit, from: -wheelOffset(spin.digit, digit), turn: spin.turn + 1, first: false });
  }
  const roll = spin.turn === 0 ? undefined : spin.turn % 2 ? "is-roll-a" : "is-roll-b";
  return (
    <span className={cx("bb-roll__col", roll, spin.first && "is-spin-in")} style={{ "--from": spin.from, "--i": index } as CSSProperties}>
      <span className="bb-roll__wheel">
        {LAPS.map((lap) =>
          DIGITS.map((g) => (
            <span key={`${lap}-${g}`} className="bb-roll__glyph" data-g={g} style={{ "--o": wheelOffset(g, spin.digit) - lap * 10 } as CSSProperties} />
          )),
        )}
      </span>
    </span>
  );
}

/** The last value each named figure showed, per page, for the session. */
const lastShown = new Map<string, string>();
const memoryKey = (id: string) => `${typeof window === "undefined" ? "" : window.location.pathname}|${id}`;

/**
 * A number whose digits roll like a ticker: it spins in when it first appears, and each change rolls every digit
 * through the ones in between to its new value. Everything else (currency signs, commas, units, letters) stays put.
 * Screen readers get the plain text once; the rolling part is hidden from them. Digits line up from the right, so
 * "99" to "100" adds a column on the left (which spins in) and the others roll. People who ask for less motion see
 * the value at once (the CSS turns the motion off).
 */
export function RollingNumber({ value, id, className }: RollingNumberProps) {
  const text = String(value);
  // A named figure seen before on this page starts at its last value and rolls to the new one; anything else spins in.
  const [start] = useState(() => {
    const seen = id ? lastShown.get(memoryKey(id)) : undefined;
    return { shown: seen ?? text, spinIn: seen === undefined || seen === text };
  });
  const [shown, setShown] = useState(start.shown);
  useEffect(() => {
    if (id) lastShown.set(memoryKey(id), text);
  }, [id, text]);
  // Two frames, so a rebuilt card first draws its last value and the roll then shows.
  useEffect(() => {
    if (shown === text) return;
    let second = 0;
    const first = requestAnimationFrame(() => {
      second = requestAnimationFrame(() => setShown(text));
    });
    return () => {
      cancelAnimationFrame(first);
      cancelAnimationFrame(second);
    };
  }, [shown, text]);

  const chars = Array.from(shown);
  let column = 0;
  return (
    <span className={cx("bb-roll", className)}>
      <span className="bb-sr">{text}</span>
      <span className="bb-roll__value" aria-hidden>
        {chars.map((ch, i) => {
          const key = chars.length - 1 - i;
          if (!/[0-9]/.test(ch)) return <span key={`c${key}-${ch}`} className="bb-roll__char" data-g={ch} />;
          const at = column++;
          return <DigitColumn key={`d${key}`} digit={Number(ch)} index={at} spinIn={start.spinIn} />;
        })}
      </span>
    </span>
  );
}

/** Elements whose text must stay plain text (SVG, form values, code, scripts). */
const KEEP = new Set(["svg", "text", "tspan", "title", "desc", "option", "textarea", "select", "input", "script", "style", "code", "pre", "kbd"]);

/**
 * Rolls every number inside `node`: strings and numbers with a digit become RollingNumbers, walking into plain
 * elements (span, b, strong...) but never into components (they render their own text) or the elements in KEEP.
 * For shared components that show numbers given to them as markup: table cells, card metas.
 */
export function rollDigits(node: ReactNode): ReactNode {
  if (typeof node === "number") return <RollingNumber value={node} />;
  if (typeof node === "string") return /[0-9]/.test(node) ? <RollingNumber value={node} /> : node;
  if (Array.isArray(node)) return node.map((child, i) => <Fragment key={i}>{rollDigits(child)}</Fragment>);
  if (!isValidElement(node)) return node;
  const element = node as ReactElement<{ children?: ReactNode; dangerouslySetInnerHTML?: unknown }>;
  const plain = element.type === Fragment || (typeof element.type === "string" && !KEEP.has(element.type));
  if (!plain || element.props.dangerouslySetInnerHTML || element.props.children === undefined) return node;
  return cloneElement(element, undefined, rollDigits(element.props.children));
}
