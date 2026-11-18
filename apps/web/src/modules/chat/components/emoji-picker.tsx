"use client";

import { useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent } from "react";
import { createPortal } from "react-dom";
import { Search } from "lucide-react";
import { cx, placePopover, type PopoverPlacement } from "@big-brain/ui";
import { EMOJI, QUICK_REACTIONS, searchEmoji } from "../lib/emoji";

const WIDTH = 296;
const HEIGHT = 268;
const COLUMNS = 8;

export interface EmojiPickerProps {
  open: boolean;
  /** The element the picker opens next to. */
  anchor: HTMLElement | null;
  /** Names the picker: "Add a reaction", "Insert emoji". */
  label: string;
  onPick: (emoji: string) => void;
  onClose: () => void;
}

/**
 * A small emoji popover: a search box and a grid of emoji. Arrow keys move in
 * the grid, Enter picks, Escape closes and focus goes back where it was.
 * The design system has no emoji picker yet; this borrows the Menu's look.
 */
export function EmojiPicker({ open, anchor, label, onPick, onClose }: EmojiPickerProps) {
  const id = useId();
  const ref = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState("");
  const [place, setPlace] = useState<PopoverPlacement | null>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  const list = query.trim()
    ? searchEmoji(query, 40).map((e) => e.char)
    : [...QUICK_REACTIONS, ...EMOJI.map((e) => e.char).filter((c) => !QUICK_REACTIONS.includes(c))];

  useLayoutEffect(() => {
    if (!open || !anchor) {
      setPlace(null);
      return;
    }
    const update = () => {
      const r = anchor.getBoundingClientRect();
      setPlace(
        placePopover(
          { top: r.top, left: r.left, width: r.width, height: r.height },
          { width: Math.min(WIDTH, window.innerWidth - 16), height: HEIGHT },
          { width: window.innerWidth, height: window.innerHeight },
          { align: "end" },
        ),
      );
    };
    update();
    window.addEventListener("resize", update);
    return () => window.removeEventListener("resize", update);
  }, [open, anchor]);

  // Remember where focus was, close on a press outside or Escape, and give focus back on close.
  useEffect(() => {
    if (!open) return;
    setQuery("");
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const onDown = (event: PointerEvent) => {
      if (ref.current && !ref.current.contains(event.target as Node)) onCloseRef.current();
    };
    const onKey = (event: globalThis.KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      onCloseRef.current();
    };
    document.addEventListener("pointerdown", onDown, true);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDown, true);
      document.removeEventListener("keydown", onKey);
      if (opener?.isConnected) opener.focus();
    };
  }, [open]);

  // Focus the search box once the picker is placed (it is hidden until then, and hidden elements cannot take focus).
  const placed = place !== null;
  useEffect(() => {
    if (open && placed) searchRef.current?.focus();
  }, [open, placed]);

  if (!open || !anchor || typeof document === "undefined") return null;

  const buttons = () => Array.from(ref.current?.querySelectorAll<HTMLButtonElement>("button[data-emoji]") ?? []);

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      onClose();
      return;
    }
    const all = buttons();
    if (event.key === "Tab") {
      // Two stops, kept inside: the search box and the grid.
      event.preventDefault();
      if (all.includes(document.activeElement as HTMLButtonElement)) searchRef.current?.focus();
      else all[0]?.focus();
      return;
    }
    const at = all.indexOf(document.activeElement as HTMLButtonElement);
    if (document.activeElement === searchRef.current) {
      if (event.key === "ArrowDown") {
        event.preventDefault();
        all[0]?.focus();
      } else if (event.key === "Enter" && list[0]) {
        event.preventDefault();
        onPick(list[0]);
      }
      return;
    }
    if (at < 0) return;
    const move: Record<string, number> = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: COLUMNS, ArrowUp: -COLUMNS };
    const step = move[event.key];
    if (step === undefined) return;
    event.preventDefault();
    const next = at + step;
    if (next < 0) searchRef.current?.focus();
    else all[Math.min(next, all.length - 1)]?.focus();
  };

  return createPortal(
    <div
      ref={ref}
      role="dialog"
      aria-label={label}
      data-bb-overlay=""
      className="bb-menu fixed z-[60] flex flex-col shadow-menu"
      style={{
        top: place?.top ?? 0,
        left: place?.left ?? 0,
        width: Math.min(WIDTH, typeof window === "undefined" ? WIDTH : window.innerWidth - 16),
        maxHeight: place?.maxHeight,
        visibility: place ? "visible" : "hidden",
      }}
      onKeyDown={onKeyDown}
    >
      <div className="bb-menu__search">
        <div className="bb-control">
          <Search className="bb-ico" aria-hidden />
          <input
            ref={searchRef}
            className="bb-input"
            placeholder="Search emoji"
            aria-label="Search emoji"
            aria-controls={`${id}-grid`}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>
      </div>
      <div id={`${id}-grid`} role="group" aria-label="Emoji" className="grid min-h-0 grid-cols-8 gap-0.5 overflow-y-auto">
        {list.map((char) => {
          const entry = EMOJI.find((e) => e.char === char);
          const name = entry?.name.replace(/_/g, " ") ?? char;
          return (
            <button
              key={char}
              type="button"
              data-emoji=""
              tabIndex={-1}
              className={cx(
                "grid aspect-square cursor-pointer place-content-center rounded-md border-0 bg-transparent text-[20px] leading-none",
                "hover:bg-accent-soft focus-visible:bg-accent-soft focus-visible:shadow-focus focus-visible:outline-none",
              )}
              aria-label={name}
              title={name}
              onClick={() => onPick(char)}
            >
              {char}
            </button>
          );
        })}
      </div>
      {list.length === 0 && <p className="bb-muted m-0 px-2 py-3 text-[13px]">No emoji match &ldquo;{query}&rdquo;</p>}
    </div>,
    document.body,
  );
}
