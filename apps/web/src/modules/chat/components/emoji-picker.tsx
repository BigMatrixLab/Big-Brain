"use client";

import { useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent, type RefObject } from "react";
import { createPortal } from "react-dom";
import { Search } from "lucide-react";
import { cx, placePopover, type PopoverPlacement } from "@big-brain/ui";
import { EMOJI, QUICK_REACTIONS, searchEmoji, type EmojiEntry } from "../lib/emoji";
import { useEmojiGroups } from "../lib/emoji-full";
import { readRecentEmoji, rememberEmoji } from "../lib/emoji-recent";

const WIDTH = 356;
const HEIGHT = 420;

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
 * The emoji popover: a search box, tabs for every Unicode emoji group, a Recent row and the full set (about 1,900,
 * loaded the first time it opens). Pointing at an emoji shows its name at the bottom. Arrow keys move in the grid, Enter picks, Escape closes and focus goes back where it was.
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

  const groups = useEmojiGroups(open);
  const [recent, setRecent] = useState<string[]>([]);
  const searching = query.trim().length > 0;
  const found: EmojiEntry[] = searching ? searchEmoji(query, 120) : [];
  const list = searching ? found.map((e) => e.char) : [];
  const names = new Map<string, string>();
  for (const e of EMOJI) names.set(e.char, e.name);
  for (const g of groups ?? []) for (const e of g.items) if (!names.has(e.char)) names.set(e.char, e.name);
  // Until the full set arrives, the curated list stands in.
  const sections: Array<{ key: string; label: string; chars: string[] }> = searching
    ? [{ key: "found", label: "Results", chars: list }]
    : [
        { key: "recent", label: "Recent", chars: recent.length > 0 ? recent : QUICK_REACTIONS },
        ...(groups
          ? groups.map((g) => ({ key: g.key, label: g.label, chars: g.items.map((e) => e.char) }))
          : [{ key: "all", label: "Emoji", chars: EMOJI.map((e) => e.char) }]),
      ];
  const empty = searching && list.length === 0;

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
    setRecent(readRecentEmoji());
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
        pick(list[0]);
      }
      return;
    }
    if (at < 0) return;
    const current = all[at]!;
    if (event.key === "ArrowRight" || event.key === "ArrowLeft") {
      event.preventDefault();
      all[Math.max(0, Math.min(all.length - 1, at + (event.key === "ArrowRight" ? 1 : -1)))]?.focus();
      return;
    }
    if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
    event.preventDefault();
    // The grid has headings between groups, so move by position: the nearest button on the next row up or down.
    const from = current.getBoundingClientRect();
    const down = event.key === "ArrowDown";
    let best: HTMLButtonElement | null = null;
    let bestScore = Infinity;
    for (const button of all) {
      const r = button.getBoundingClientRect();
      const dy = down ? r.top - from.bottom + 1 : from.top - r.bottom + 1;
      if (dy < 0) continue;
      const score = dy * 1000 + Math.abs(r.left - from.left);
      if (score < bestScore) {
        bestScore = score;
        best = button;
      }
    }
    if (best) best.focus();
    else if (!down) searchRef.current?.focus();
  };

  const pick = (char: string) => {
    rememberEmoji(char);
    onPick(char);
  };

  const jump = (key: string) => {
    ref.current?.querySelector<HTMLElement>(`[data-section="${key}"]`)?.scrollIntoView({ block: "start" });
  };

  return createPortal(
    <div
      ref={ref}
      role="dialog"
      aria-label={label}
      data-bb-overlay=""
      className="bb-menu fixed z-[60] flex flex-col bg-surface shadow-menu [backdrop-filter:none]"
      style={{
        top: place?.top ?? 0,
        left: place?.left ?? 0,
        width: Math.min(WIDTH, typeof window === "undefined" ? WIDTH : window.innerWidth - 16),
        height: Math.min(HEIGHT, place?.maxHeight ?? HEIGHT),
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
      {!searching && groups ? (
        <div role="toolbar" aria-label="Emoji groups" className="grid shrink-0 grid-cols-10 border-b border-separator px-1.5 pb-1.5">
          {[{ key: "recent", label: "Recent", icon: "🕘" }, ...groups].map((g) => (
            <button
              key={g.key}
              type="button"
              tabIndex={-1}
              className="grid h-8 min-w-0 cursor-pointer place-content-center rounded-control border-0 bg-transparent p-0 text-[18px] leading-none pointer-coarse:h-11 hover:bg-accent-soft focus-visible:shadow-focus focus-visible:outline-none"
              aria-label={g.label}
              title={g.label}
              onClick={() => jump(g.key)}
            >
              {g.icon}
            </button>
          ))}
        </div>
      ) : null}
      <div id={`${id}-grid`} role="group" aria-label="Emoji" className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-1.5 pb-1.5 [scrollbar-width:thin]">
        {sections.map((section) => (
          <section key={section.key} data-section={section.key} className="[content-visibility:auto] [contain-intrinsic-size:auto_200px]">
            <h3 className="bb-label sticky top-0 z-[1] m-0 bg-surface px-0.5 py-1 text-[12px]">{section.label}</h3>
            <div className="grid grid-cols-8 gap-1">
              {section.chars.map((char) => {
                const name = (names.get(char) ?? char).replace(/_/g, " ");
                return (
                  <button
                    key={char}
                    type="button"
                    data-emoji={char}
                    tabIndex={-1}
                    className={cx(
                      "grid aspect-square cursor-pointer place-content-center rounded-control border-0 bg-transparent p-0 text-[25px] leading-none",
                      "hover:bg-accent-soft focus-visible:bg-accent-soft focus-visible:shadow-focus focus-visible:outline-none",
                    )}
                    aria-label={name}
                    onClick={() => pick(char)}
                  >
                    {char}
                  </button>
                );
              })}
            </div>
          </section>
        ))}
        {!searching && !groups ? <p className="bb-muted m-0 px-1 py-2 text-[13px]">Loading all emoji...</p> : null}
      </div>
      {empty && <p className="bb-muted m-0 px-2 py-3 text-[13px]">No emoji match &ldquo;{query}&rdquo;</p>}
      <NameStrip picker={ref} />
    </div>,
    document.body,
  );
}

/**
 * The name of the emoji under the pointer or with the focus, along the bottom. It listens on the picker and keeps its own
 * state, so moving the pointer does not redraw the 1,900 buttons. Hidden on touch screens, where nothing is pointed at.
 */
function NameStrip({ picker }: { picker: RefObject<HTMLDivElement | null> }) {
  const [shown, setShown] = useState<{ char: string; name: string } | null>(null);

  useEffect(() => {
    const el = picker.current;
    if (!el) return;
    const show = (event: Event) => {
      const button = (event.target as Element).closest<HTMLElement>("button[data-emoji]");
      if (button) setShown({ char: button.dataset.emoji ?? "", name: button.getAttribute("aria-label") ?? "" });
    };
    el.addEventListener("pointerover", show);
    el.addEventListener("focusin", show);
    return () => {
      el.removeEventListener("pointerover", show);
      el.removeEventListener("focusin", show);
    };
  }, [picker]);

  return (
    <div aria-hidden className="flex h-10 shrink-0 items-center gap-2.5 border-t border-separator px-2.5 text-[13px] pointer-coarse:hidden">
      {shown ? (
        <>
          <span className="text-[24px] leading-none">{shown.char}</span>
          <span className="min-w-0 truncate first-letter:uppercase">{shown.name}</span>
        </>
      ) : (
        <span className="text-text-muted">Point at an emoji to see its name</span>
      )}
    </div>
  );
}
