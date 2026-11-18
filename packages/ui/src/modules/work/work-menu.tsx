import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
  type RefObject,
} from "react";
import type { LucideIcon } from "lucide-react";
import { Check } from "lucide-react";
import { cx } from "../../lib/cx";

/**
 * A small action menu for the work pieces (card Move to, message More, lane actions).
 * It renders the Menu preview's `bb-menu` markup with role="menu", arrow keys,
 * Home, End, type-ahead and Escape. Swap for the overlays Menu once it exists.
 */
export interface WorkMenuItem {
  id: string;
  label: string;
  icon?: LucideIcon;
  /** Shows a check on the right (the current lane, a set option). */
  checked?: boolean;
  disabled?: boolean;
  danger?: boolean;
  /** Draws a separator above this item. */
  separatorBefore?: boolean;
  /** Group heading above this item. */
  group?: string;
  /** Keycap shown on the right. */
  shortcut?: string;
}

export interface WorkMenuProps {
  /** Names the menu for screen readers: "Move Ship sign-in with 2FA". */
  label: string;
  items: WorkMenuItem[];
  open: boolean;
  onClose: (reason: "select" | "escape" | "outside" | "tab") => void;
  onSelect: (id: string) => void;
  /** The button that opened it: focus returns there and outside clicks on it are ignored. */
  anchorRef: RefObject<HTMLElement | null>;
  /** Horizontal edge to align to. */
  align?: "start" | "end";
  className?: string;
}

const MARGIN = 8;

export function WorkMenu({
  label,
  items,
  open,
  onClose,
  onSelect,
  anchorRef,
  align = "end",
  className,
}: WorkMenuProps) {
  const menuRef = useRef<HTMLDivElement>(null);
  const id = `bbmenu${useId().replace(/:/g, "")}`;
  const typed = useRef({ text: "", at: 0 });
  const [flip, setFlip] = useState(false);

  const enabledButtons = useCallback(
    () => Array.from(menuRef.current?.querySelectorAll<HTMLButtonElement>("[role^=menuitem]:not([disabled])") ?? []),
    [],
  );

  // Focus the first enabled item when it opens; open upwards when there is no room below.
  useLayoutEffect(() => {
    if (!open) return;
    const rect = menuRef.current?.getBoundingClientRect();
    if (rect) setFlip(rect.bottom > window.innerHeight - MARGIN && rect.top - rect.height > MARGIN);
    const first = enabledButtons().find((b) => b.getAttribute("aria-checked") !== "true") ?? enabledButtons()[0];
    first?.focus();
  }, [open, enabledButtons]);

  useEffect(() => {
    if (!open) return;
    const onPointer = (event: PointerEvent) => {
      const target = event.target as Node;
      if (menuRef.current?.contains(target) || anchorRef.current?.contains(target)) return;
      onClose("outside");
    };
    document.addEventListener("pointerdown", onPointer, true);
    return () => document.removeEventListener("pointerdown", onPointer, true);
  }, [open, onClose, anchorRef]);

  if (!open) return null;

  const move = (delta: number | "first" | "last") => {
    const buttons = enabledButtons();
    if (buttons.length === 0) return;
    const current = buttons.indexOf(document.activeElement as HTMLButtonElement);
    let next = 0;
    if (delta === "first") next = 0;
    else if (delta === "last") next = buttons.length - 1;
    else next = (current + delta + buttons.length) % buttons.length;
    buttons[next]?.focus();
  };

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    // Keys stay inside the menu so the card or message under it does not react.
    event.stopPropagation();
    switch (event.key) {
      case "ArrowDown":
        event.preventDefault();
        move(1);
        return;
      case "ArrowUp":
        event.preventDefault();
        move(-1);
        return;
      case "Home":
        event.preventDefault();
        move("first");
        return;
      case "End":
        event.preventDefault();
        move("last");
        return;
      case "Escape":
        event.preventDefault();
        onClose("escape");
        anchorRef.current?.focus();
        return;
      case "Tab":
        onClose("tab");
        return;
      default:
        break;
    }
    if (event.key.length === 1 && /\S/.test(event.key) && !event.ctrlKey && !event.metaKey && !event.altKey) {
      const now = Date.now();
      typed.current = { text: now - typed.current.at > 600 ? event.key : typed.current.text + event.key, at: now };
      const query = typed.current.text.toLowerCase();
      const match = enabledButtons().find((b) => (b.textContent ?? "").trim().toLowerCase().startsWith(query));
      match?.focus();
    }
  };

  const choose = (item: WorkMenuItem) => {
    if (item.disabled) return;
    onSelect(item.id);
    onClose("select");
    anchorRef.current?.focus();
  };

  const checkable = items.some((i) => i.checked !== undefined);

  return (
    <div
      ref={menuRef}
      id={id}
      role="menu"
      aria-label={label}
      tabIndex={-1}
      onKeyDown={onKeyDown}
      className={cx(
        "bb-menu absolute z-40 w-max max-w-[min(280px,calc(100vw-32px))]",
        align === "end" ? "right-0" : "left-0",
        flip ? "bottom-full mb-1" : "top-full mt-1",
        className,
      )}
    >
      {items.map((item) => {
        const Icon = item.icon;
        return (
          <MenuFragment key={item.id} separator={item.separatorBefore} group={item.group}>
            <button
              type="button"
              role={checkable ? "menuitemradio" : "menuitem"}
              aria-checked={checkable ? Boolean(item.checked) : undefined}
              disabled={item.disabled}
              className={cx(
                "bb-menu__item disabled:cursor-not-allowed disabled:opacity-50",
                item.danger && "bb-menu__item--danger",
              )}
              onClick={() => choose(item)}
            >
              {Icon && <Icon className="bb-ico" aria-hidden />}
              {item.label}
              {item.shortcut && <kbd className="bb-kbd">{item.shortcut}</kbd>}
              {item.checked && <Check className="bb-ico bb-menu__check" aria-hidden />}
            </button>
          </MenuFragment>
        );
      })}
    </div>
  );
}

function MenuFragment({ separator, group, children }: { separator?: boolean; group?: string; children: ReactNode }) {
  return (
    <>
      {separator && <div className="bb-menu__sep" role="separator" />}
      {group && (
        <span className="bb-label bb-menu__group block" role="presentation">
          {group}
        </span>
      )}
      {children}
    </>
  );
}

/** Open state for a menu plus the ref for its trigger. */
export function useWorkMenu() {
  const [open, setOpen] = useState(false);
  const anchorRef = useRef<HTMLButtonElement>(null);
  const close = useCallback(() => setOpen(false), []);
  return { open, setOpen, close, anchorRef };
}
