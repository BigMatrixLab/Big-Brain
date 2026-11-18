import {
  cloneElement,
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type FocusEvent,
  type PointerEvent,
  type ReactElement,
  type ReactNode,
} from "react";
import { cx } from "../lib/cx";
import { Kbd } from "./kbd";

type TriggerProps = { "aria-describedby"?: string };

export interface TooltipProps {
  /** Two to four words naming the control. Never essential information. */
  content: ReactNode;
  /** Shortcut keys shown in keycaps, for example "N" or ["Mod", "K"]. */
  shortcut?: string | string[];
  /** Hover delay in ms. Keyboard focus shows it at once. Default 500. */
  delay?: number;
  /**
   * Link the tooltip to the trigger with aria-describedby. Default true.
   * IconButton turns it off when the tooltip only repeats its aria-label.
   */
  describe?: boolean;
  /** Keep it open (for specimens and screenshots). */
  open?: boolean;
  /** One focusable element: a button, link or field. */
  children: ReactElement<TriggerProps>;
  /** Class for the wrapper. */
  className?: string;
}

const EDGE = 8;
const HIDE_GRACE = 120;

/**
 * Short label shown under a control on hover (after `delay`) and at once on
 * keyboard focus. Escape hides it; the pointer can move onto it without it closing.
 * Spec: design/components/standard/Tooltip.
 */
export function Tooltip({ content, shortcut, delay = 500, describe = true, open: forced, children, className }: TooltipProps) {
  const tipId = `bbtip${useId().replace(/:/g, "")}`;
  const [shown, setShown] = useState(false);
  const [shift, setShift] = useState(0);
  const tipRef = useRef<HTMLSpanElement>(null);
  const showTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const hideTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const open = forced ?? shown;

  const clearTimers = useCallback(() => {
    clearTimeout(showTimer.current);
    clearTimeout(hideTimer.current);
  }, []);

  const show = useCallback(() => {
    clearTimers();
    setShown(true);
  }, [clearTimers]);

  const hide = useCallback(() => {
    clearTimers();
    setShown(false);
  }, [clearTimers]);

  useEffect(() => clearTimers, [clearTimers]);

  // Escape hides the tooltip first, before anything around it reacts.
  useEffect(() => {
    if (!shown) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.stopPropagation();
      hide();
    };
    document.addEventListener("keydown", onKey, true);
    return () => document.removeEventListener("keydown", onKey, true);
  }, [shown, hide]);

  // Keep it inside the viewport on narrow screens.
  useLayoutEffect(() => {
    if (!open) {
      setShift(0);
      return;
    }
    const rect = tipRef.current?.getBoundingClientRect();
    if (!rect) return;
    const width = document.documentElement.clientWidth;
    if (rect.right > width - EDGE) setShift(Math.round(width - EDGE - rect.right));
    else if (rect.left < EDGE) setShift(Math.round(EDGE - rect.left));
  }, [open]);

  const onPointerEnter = (event: PointerEvent) => {
    if (event.pointerType === "touch") return;
    clearTimeout(hideTimer.current);
    if (shown) return;
    clearTimeout(showTimer.current);
    showTimer.current = setTimeout(() => setShown(true), delay);
  };

  const onPointerLeave = () => {
    clearTimeout(showTimer.current);
    hideTimer.current = setTimeout(() => setShown(false), HIDE_GRACE);
  };

  const onFocus = (event: FocusEvent) => {
    let keyboard = true;
    try {
      keyboard = (event.target as Element).matches(":focus-visible");
    } catch {
      // Older browsers without :focus-visible: show on every focus.
    }
    if (keyboard) show();
  };

  const keys = shortcut === undefined ? [] : Array.isArray(shortcut) ? shortcut : [shortcut];
  const existing = children.props["aria-describedby"];
  const trigger = describe
    ? cloneElement(children, { "aria-describedby": existing ? `${existing} ${tipId}` : tipId })
    : children;

  return (
    <span
      className={cx("relative inline-flex", className)}
      onPointerEnter={onPointerEnter}
      onPointerLeave={onPointerLeave}
      onFocus={onFocus}
      onBlur={hide}
    >
      {trigger}
      <span
        ref={tipRef}
        id={tipId}
        role="tooltip"
        className={cx("bb-tooltip absolute top-full left-0 z-50 mt-2.5 w-max", !open && "hidden")}
        style={shift ? { translate: `${shift}px 0` } : undefined}
      >
        {content}
        {keys.map((key, index) => (
          <Kbd key={`${key}-${index}`}>{key}</Kbd>
        ))}
      </span>
    </span>
  );
}
