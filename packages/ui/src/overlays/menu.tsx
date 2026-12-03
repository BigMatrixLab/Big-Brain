"use client";

import {
  cloneElement,
  Fragment,
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type HTMLAttributes,
  type KeyboardEvent as ReactKeyboardEvent,
  type MouseEvent as ReactMouseEvent,
  type ReactElement,
  type ReactNode,
  type Ref,
} from "react";
import { createPortal } from "react-dom";
import type { LucideIcon } from "lucide-react";
import { Check, ChevronRight, Search } from "lucide-react";
import { cx } from "../lib/cx";
import { useGlide } from "../lib/glide";
import { useIsClient } from "./dom";
import { isPrintableKey, nextRovingIndex, typeaheadMatch } from "./keyboard";
import { placePopover, type PopoverPlacement } from "./position";

interface MenuEntryBase {
  id: string;
  label: string;
  /** Lucide icon. Give every item an icon, or none, so labels line up. */
  icon?: LucideIcon;
  /** Replaces the icon, for example an avatar. */
  leading?: ReactNode;
  /** Second line in muted text. */
  description?: string;
  disabled?: boolean;
  onSelect?: () => void;
}

export interface MenuActionItem extends MenuEntryBase {
  kind?: "item";
  /** Shortcut keycap, such as "E". Also set as `aria-keyshortcuts`. */
  shortcut?: string;
  /** Destructive: red, and placed last after a separator. */
  danger?: boolean;
  /** Opens another menu: shows a chevron and sets `aria-haspopup`. */
  submenu?: boolean;
}

export interface MenuCheckItem extends MenuEntryBase {
  /** `checkbox` keeps the menu open for picking several; `radio` picks one and closes. */
  kind: "checkbox" | "radio";
  checked: boolean;
}

export interface MenuSeparator {
  kind: "separator";
  id: string;
}

export interface MenuGroupLabel {
  kind: "group";
  id: string;
  label: string;
}

export type MenuItem = MenuActionItem | MenuCheckItem;
export type MenuEntry = MenuItem | MenuSeparator | MenuGroupLabel;

type TriggerProps = HTMLAttributes<HTMLElement> & { ref?: Ref<HTMLElement> };

export interface MenuProps {
  /** The button that opens the menu. It receives ref, id, ARIA and handlers. */
  trigger: ReactElement<TriggerProps>;
  items: MenuEntry[];
  /** Accessible name. Defaults to the trigger's label. */
  label?: string;
  /** Line up the menu's start or end edge with the trigger. */
  align?: "start" | "end";
  /** Adds a search box at the top that filters items. Use for long lists (people, projects). */
  searchPlaceholder?: string;
  /** Shown when the search matches nothing. */
  emptyText?: string;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  className?: string;
  /** Static content above the items, such as the account card in the profile menu. Not focusable. */
  header?: ReactNode;
}

const isItem = (entry: MenuEntry): entry is MenuItem => entry.kind !== "separator" && entry.kind !== "group";
const isCheck = (item: MenuItem): item is MenuCheckItem => item.kind === "checkbox" || item.kind === "radio";

type Block = { type: "sep"; id: string } | { type: "group"; id: string; label?: string; items: MenuItem[] };

function toBlocks(entries: MenuEntry[]): Block[] {
  const blocks: Block[] = [];
  let group: Extract<Block, { type: "group" }> | null = null;
  for (const entry of entries) {
    if (entry.kind === "separator") {
      blocks.push({ type: "sep", id: entry.id });
      group = null;
    } else if (entry.kind === "group") {
      group = { type: "group", id: entry.id, label: entry.label, items: [] };
      blocks.push(group);
    } else {
      if (!group) {
        group = { type: "group", id: `${entry.id}-group`, items: [] };
        blocks.push(group);
      }
      group.items.push(entry);
    }
  }
  return blocks;
}

function assignRef<T>(ref: Ref<T> | undefined, value: T | null) {
  if (typeof ref === "function") ref(value);
  else if (ref) (ref as { current: T | null }).current = value;
}

/** Button-triggered menu. Spec: design/components/standard/Menu. */
export function Menu({
  trigger,
  items,
  label,
  align = "start",
  searchPlaceholder,
  emptyText = "No matches",
  open: openProp,
  onOpenChange,
  className,
  header,
}: MenuProps) {
  const isClient = useIsClient();
  const id = useId();
  const menuId = `${id}-menu`;
  const triggerId = trigger.props.id ?? `${id}-trigger`;
  const [openState, setOpenState] = useState(false);
  const open = openProp ?? openState;
  const [active, setActive] = useState(-1);
  const [query, setQuery] = useState("");
  const [placement, setPlacement] = useState<PopoverPlacement | null>(null);
  const triggerRef = useRef<HTMLElement | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  useGlide(menuRef, ".bb-menu__item", open && isClient);
  const searchRef = useRef<HTMLInputElement>(null);
  const itemRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const typed = useRef({ text: "", timer: 0 });
  const searchable = searchPlaceholder !== undefined;

  const q = query.trim().toLocaleLowerCase();
  const visible: MenuItem[] = items
    .filter(isItem)
    .filter((item) => !q || `${item.label} ${item.description ?? ""}`.toLocaleLowerCase().includes(q));
  const disabled = visible.map((item) => item.disabled === true);

  const setOpen = useCallback(
    (next: boolean) => {
      setOpenState(next);
      onOpenChange?.(next);
    },
    [onOpenChange],
  );

  const openMenu = (focus: "first" | "last") => {
    const enabled = items.filter(isItem).map((item) => item.disabled === true);
    setQuery("");
    setPlacement(null);
    setActive(searchable ? -1 : (nextRovingIndex(focus === "first" ? "Home" : "End", -1, enabled, "vertical") ?? -1));
    setOpen(true);
  };

  const close = useCallback(
    (returnFocus: boolean) => {
      setOpen(false);
      if (returnFocus) triggerRef.current?.focus();
    },
    [setOpen],
  );

  // Place below the trigger (flip above when there is no room) and follow scrolling.
  useLayoutEffect(() => {
    if (!open || !isClient) return;
    const place = () => {
      const t = triggerRef.current?.getBoundingClientRect();
      const m = menuRef.current;
      if (!t || !m) return;
      // A menu can cap its own height in CSS with `--menu-max` (px); place it by that height, not the whole list's.
      const cap = parseFloat(getComputedStyle(m).getPropertyValue("--menu-max"));
      const size = { width: m.offsetWidth, height: Number.isFinite(cap) ? Math.min(m.scrollHeight, cap) : m.scrollHeight };
      setPlacement(placePopover(t, size, { width: window.innerWidth, height: window.innerHeight }, { align }));
    };
    place();
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, true);
    return () => {
      window.removeEventListener("resize", place);
      window.removeEventListener("scroll", place, true);
    };
  }, [open, isClient, align, visible.length]);

  // Move real focus with the active item; search menus start in the search box.
  useEffect(() => {
    if (!open || !placement) return;
    if (active >= 0) itemRefs.current[active]?.focus();
    else if (searchable) searchRef.current?.focus();
    else menuRef.current?.focus();
  }, [open, placement, active, searchable]);

  // Close on a press outside the menu and its trigger.
  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node;
      if (menuRef.current?.contains(target) || triggerRef.current?.contains(target)) return;
      close(false);
    };
    document.addEventListener("pointerdown", onPointerDown);
    return () => document.removeEventListener("pointerdown", onPointerDown);
  }, [open, close]);

  const select = (item: MenuItem) => {
    if (item.disabled) return;
    item.onSelect?.();
    if (item.kind !== "checkbox") close(true);
  };

  const move = (key: string) => {
    const from = active < 0 && key === "ArrowUp" ? "End" : active < 0 && key === "ArrowDown" ? "Home" : key;
    const next = nextRovingIndex(from, active, disabled, "vertical");
    if (next !== null) setActive(next);
    return next !== null;
  };

  const onMenuKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    const inSearch = event.target === searchRef.current;
    const { key } = event;
    // The menu is portalled, but React still bubbles its keys to a Modal around
    // the trigger; keep Escape and Tab from closing or trapping there too.
    if (key === "Escape" || key === "Tab") {
      event.preventDefault();
      event.stopPropagation();
      close(true);
    } else if (key === "ArrowDown" || key === "ArrowUp" || (!inSearch && (key === "Home" || key === "End"))) {
      event.preventDefault();
      move(key);
    } else if (inSearch && key === "Enter") {
      event.preventDefault();
      const first = visible.find((item) => !item.disabled);
      if (first) select(first);
    } else if (!inSearch && isPrintableKey(event)) {
      if (searchable) {
        // The character lands in the search box once it has focus.
        setActive(-1);
        searchRef.current?.focus();
        return;
      }
      window.clearTimeout(typed.current.timer);
      typed.current.text += key;
      typed.current.timer = window.setTimeout(() => (typed.current.text = ""), 600);
      const match = typeaheadMatch(
        visible.map((item) => item.label),
        disabled,
        active,
        typed.current.text,
      );
      if (match !== null) setActive(match);
    }
  };

  const onTriggerClick = (event: ReactMouseEvent<HTMLElement>) => {
    trigger.props.onClick?.(event);
    if (event.defaultPrevented) return;
    if (open) close(false);
    else openMenu("first");
  };

  const onTriggerKeyDown = (event: ReactKeyboardEvent<HTMLElement>) => {
    trigger.props.onKeyDown?.(event);
    if (event.defaultPrevented) return;
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      openMenu(event.key === "ArrowDown" ? "first" : "last");
    }
  };

  const triggerElement = cloneElement(trigger, {
    id: triggerId,
    ref: (node: HTMLElement | null) => {
      triggerRef.current = node;
      assignRef(trigger.props.ref, node);
    },
    "aria-haspopup": "menu",
    "aria-expanded": open,
    "aria-controls": open ? menuId : undefined,
    onClick: onTriggerClick,
    onKeyDown: onTriggerKeyDown,
  });

  itemRefs.current = [];
  let index = -1;
  const renderItem = (item: MenuItem) => {
    index += 1;
    const i = index;
    const Icon = item.icon;
    const check = isCheck(item) ? item : null;
    const action = isCheck(item) ? null : item;
    const shortcut = action?.shortcut;
    return (
      <button
        key={item.id}
        ref={(node) => {
          itemRefs.current[i] = node;
        }}
        type="button"
        role={item.kind === "checkbox" ? "menuitemcheckbox" : item.kind === "radio" ? "menuitemradio" : "menuitem"}
        aria-checked={check ? check.checked : undefined}
        aria-disabled={item.disabled || undefined}
        aria-keyshortcuts={shortcut}
        data-glide-hover={i === active ? "" : undefined}
        aria-haspopup={action?.submenu ? "menu" : undefined}
        tabIndex={-1}
        className={cx(
          "bb-menu__item",
          action?.danger && "bb-menu__item--danger",
          // The row under the mouse or keyboard: the hover fill, like a Select option. The pale fill is only for the chosen one.
          i === active && "is-focus",
          item.description && "h-auto min-h-8 py-1",
          item.disabled && "cursor-not-allowed opacity-[var(--opacity-disabled)]",
        )}
        onClick={() => select(item)}
        onPointerMove={(event) => {
          if (event.pointerType === "mouse" && i !== active && !item.disabled) setActive(i);
        }}
      >
        {item.leading ?? (Icon ? <Icon className="bb-ico" aria-hidden /> : null)}
        {item.description ? (
          <span className="bb-menu__text flex flex-col">
            {item.label}
            <small>{item.description}</small>
          </span>
        ) : (
          item.label
        )}
        {shortcut ? (
          <span className="bb-kbd" aria-hidden>
            {shortcut}
          </span>
        ) : null}
        {action?.submenu ? <ChevronRight className="bb-ico bb-menu__chev ml-auto" aria-hidden /> : null}
        {check?.checked ? <Check className="bb-ico bb-menu__check ml-auto" aria-hidden /> : null}
      </button>
    );
  };

  const renderBlocks = () =>
    toBlocks(items).map((block) => {
      if (block.type === "sep") return <div key={block.id} className="bb-menu__sep" role="separator" />;
      if (!block.label) return <Fragment key={block.id}>{block.items.map(renderItem)}</Fragment>;
      const labelId = `${id}-${block.id}`;
      return (
        <div key={block.id} role="group" aria-labelledby={labelId}>
          <span id={labelId} className="bb-label bb-menu__group block" aria-hidden>
            {block.label}
          </span>
          {block.items.map(renderItem)}
        </div>
      );
    });

  const menu =
    open && isClient
      ? createPortal(
          <div
            ref={menuRef}
            id={menuId}
            data-bb-overlay=""
            role="menu"
            aria-label={label}
            aria-labelledby={label ? undefined : triggerId}
            tabIndex={-1}
            className={cx("bb-menu fixed z-[70] overflow-y-auto outline-none", className)}
            style={{
              top: placement?.top ?? 0,
              left: placement?.left ?? 0,
              maxHeight: placement?.maxHeight,
              visibility: placement ? "visible" : "hidden",
            }}
            onKeyDown={onMenuKeyDown}
          >
            {header ? (
              <div className="bb-menu__header" role="none">
                {header}
              </div>
            ) : null}
            {searchable ? (
              <div className="bb-menu__search" role="none">
                <div className="bb-control">
                  <Search className="bb-ico" aria-hidden />
                  <input
                    ref={searchRef}
                    className="bb-input"
                    placeholder={searchPlaceholder}
                    aria-label={searchPlaceholder}
                    aria-controls={menuId}
                    value={query}
                    onChange={(event) => {
                      setQuery(event.target.value);
                      setActive(-1);
                    }}
                  />
                </div>
              </div>
            ) : null}
            {q ? visible.map(renderItem) : renderBlocks()}
            {q && visible.length === 0 ? (
              <p className="bb-muted px-2.5 py-2 text-[13px]" role="none">
                {emptyText}
              </p>
            ) : null}
          </div>,
          document.body,
        )
      : null;

  return (
    <>
      {triggerElement}
      {menu}
    </>
  );
}
