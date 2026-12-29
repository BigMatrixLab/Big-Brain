"use client";

import {
  createContext,
  forwardRef,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FocusEvent as ReactFocusEvent,
  type HTMLAttributes,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
  type Ref,
} from "react";
import { createPortal } from "react-dom";
import type { LucideIcon } from "lucide-react";
import { Undo2, X } from "lucide-react";
import { Button } from "../actions/button";
import { cx } from "../lib/cx";
import { useIsClient } from "./dom";
import { TONE_ICON, toneStyle, type Tone } from "./tone";

export interface ToastAction {
  /** Verb first: "Retry now", "View card". */
  label: string;
  onClick: () => void;
  icon?: LucideIcon;
}

export interface ToastOptions {
  /** One line: what happened. "Card archived". */
  title: ReactNode;
  /** One line of detail at most. */
  description?: ReactNode;
  /** Success by default. Danger toasts stay until closed and are announced at once. */
  tone?: Tone;
  /** Replaces the tone's default icon. */
  icon?: LucideIcon;
  /** Shows an "Undo" button. Prefer this to asking "Are you sure?" first. */
  onUndo?: () => void;
  action?: ToastAction;
  /** Milliseconds before it leaves. Defaults: 5000, 10000 with an action, never for danger. `null` keeps it. */
  duration?: number | null;
}

export interface ToastProps extends Omit<HTMLAttributes<HTMLDivElement>, "title"> {
  title: ReactNode;
  description?: ReactNode;
  tone?: Tone;
  icon?: LucideIcon;
  onUndo?: () => void;
  action?: ToastAction;
  /** Shows the close button. */
  onDismiss?: () => void;
  /** Time left as a fraction (0 to 1). Shows the thin timer bar. */
  timer?: number;
  /** The timer bar's fill, for animating it. */
  timerRef?: Ref<HTMLSpanElement>;
}

/** One toast. Spec: design/components/standard/Toast. Usually created through `useToast()`. */
export const Toast = forwardRef<HTMLDivElement, ToastProps>(function Toast(
  { title, description, tone = "success", icon, onUndo, action, onDismiss, timer, timerRef, className, style, ...rest },
  ref,
) {
  const Icon = icon ?? TONE_ICON[tone];
  const hasActions = Boolean(onUndo || action);
  const ActionIcon = action?.icon;
  return (
    <div
      ref={ref}
      className={cx("bb-toast bb-cut max-w-full", className)}
      style={{ ...toneStyle(tone, false), ...style }}
      data-tone={tone}
      {...rest}
    >
      <Icon className="bb-ico" aria-hidden />
      <div className="bb-toast__body">
        {/* Only what happened is announced; Undo, the action and Dismiss stay outside the live region. */}
        <div role={tone === "danger" ? "alert" : "status"}>
          <div className="bb-toast__title">{title}</div>
          {description ? <div className="bb-toast__text">{description}</div> : null}
        </div>
        {hasActions ? (
          <div className="bb-toast__actions mt-2 flex gap-2 standard:mt-0">
            {onUndo ? (
              <Button size="sm" icon={Undo2} onClick={onUndo}>
                Undo
              </Button>
            ) : null}
            {action ? (
              <Button size="sm" variant="secondary" icon={ActionIcon} onClick={action.onClick}>
                {action.label}
              </Button>
            ) : null}
          </div>
        ) : null}
      </div>
      {onDismiss ? (
        <button type="button" className="bb-toast__close" aria-label="Dismiss" title="Dismiss" onClick={onDismiss}>
          <X className="bb-ico" aria-hidden />
        </button>
      ) : null}
      {timer !== undefined ? (
        <span className="bb-toast__timer" aria-hidden>
          <span ref={timerRef} style={{ right: `${Math.round((1 - timer) * 100)}%` }} />
        </span>
      ) : null}
    </div>
  );
});

// ---------- Provider ----------

interface ToastItem extends ToastOptions {
  id: string;
}

export interface ToastApi {
  /** Shows a toast and returns its id. */
  toast: (options: ToastOptions) => string;
  dismiss: (id: string) => void;
}

const ToastContext = createContext<ToastApi | null>(null);

/** `toast({ title, description?, tone?, onUndo?, action? })` from anywhere inside `ToastProvider`. */
export function useToast(): ToastApi {
  const api = useContext(ToastContext);
  if (!api) throw new Error("useToast must be used inside <ToastProvider>.");
  return api;
}

export interface ToastProviderProps {
  children: ReactNode;
  /** Most toasts shown at once; the oldest leaves first. */
  max?: number;
}

let counter = 0;

/**
 * Holds the toast stack for everything inside it: under the toolbar on the right on wider screens,
 * above the bottom tab bar on phones. Newest on top.
 */
export function ToastProvider({ children, max = 3 }: ToastProviderProps) {
  const [items, setItems] = useState<ToastItem[]>([]);
  const isClient = useIsClient();

  const dismiss = useCallback((id: string) => {
    setItems((current) => current.filter((item) => item.id !== id));
  }, []);

  const toast = useCallback(
    (options: ToastOptions) => {
      counter += 1;
      const id = `toast-${counter}`;
      setItems((current) => [{ ...options, id }, ...current].slice(0, max));
      return id;
    },
    [max],
  );

  const api = useMemo(() => ({ toast, dismiss }), [toast, dismiss]);

  return (
    <ToastContext.Provider value={api}>
      {children}
      {isClient
        ? createPortal(
            <div
              data-bb-overlay=""
              aria-live="polite"
              aria-label="Notifications"
              className={cx(
                "pointer-events-none fixed inset-x-4 z-[60] flex flex-col items-end gap-3 sm:left-auto",
                // Phones (under 768px): above the shell's bottom tab bar (56px plus its border) and the home indicator.
                "bottom-[calc(--spacing(17)+env(safe-area-inset-bottom))]",
                // Wider screens: below the shell's toolbar (52px in Standard, 48px in FUI), never over its buttons.
                "md:top-[calc(--spacing(13)+--spacing(4))] md:bottom-auto",
              )}
            >
              {items.map((item) => (
                <TimedToast key={item.id} item={item} onDismiss={dismiss} />
              ))}
            </div>,
            document.body,
          )
        : null}
    </ToastContext.Provider>
  );
}

function defaultDuration(item: ToastOptions): number | null {
  if (item.duration !== undefined) return item.duration;
  if (item.tone === "danger") return null;
  return item.onUndo || item.action ? 10_000 : 5_000;
}

/** A toast that leaves on its own, pausing while hovered or focused. */
function TimedToast({ item, onDismiss }: { item: ToastItem; onDismiss: (id: string) => void }) {
  const duration = defaultDuration(item);
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const [held, setHeld] = useState(false);
  const drag = useRef<{ id: number; x: number; y: number; moving: boolean } | null>(null);
  const remaining = useRef(duration ?? 0);
  const bar = useRef<HTMLSpanElement>(null);
  const animation = useRef<Animation | null>(null);
  const paused = hovered || focused || held;
  const showTimer = duration !== null && Boolean(item.onUndo || item.action);

  useEffect(() => {
    const el = bar.current;
    if (!el || duration === null || typeof el.animate !== "function") return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const anim = el.animate([{ right: "0%" }, { right: "100%" }], { duration, fill: "forwards" });
    anim.pause();
    animation.current = anim;
    return () => anim.cancel();
  }, [duration]);

  useEffect(() => {
    if (duration === null || paused) return;
    const startedAt = Date.now();
    const timeout = window.setTimeout(() => onDismiss(item.id), remaining.current);
    animation.current?.play();
    return () => {
      window.clearTimeout(timeout);
      remaining.current = Math.max(0, remaining.current - (Date.now() - startedAt));
      animation.current?.pause();
    };
  }, [duration, paused, item.id, onDismiss]);

  const onBlur = (event: ReactFocusEvent<HTMLDivElement>) => {
    if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setFocused(false);
  };

  // Touch: hold to keep it, swipe it sideways to send it away.
  const onPointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.pointerType !== "touch" || !event.isPrimary) return;
    drag.current = { id: event.pointerId, x: event.clientX, y: event.clientY, moving: false };
    setHeld(true);
  };
  const onPointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    if (!d || d.id !== event.pointerId) return;
    const dx = event.clientX - d.x;
    if (!d.moving) {
      if (Math.abs(dx) < 10 || Math.abs(dx) < Math.abs(event.clientY - d.y)) return;
      d.moving = true;
      event.currentTarget.setPointerCapture(event.pointerId);
    }
    event.currentTarget.style.transition = "none";
    event.currentTarget.style.translate = `${dx}px 0`;
    event.currentTarget.style.opacity = String(Math.max(0.3, 1 - Math.abs(dx) / 240));
  };
  const onPointerEnd = (event: ReactPointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    if (!d || d.id !== event.pointerId) return;
    drag.current = null;
    setHeld(false);
    if (d.moving && event.type === "pointerup" && Math.abs(event.clientX - d.x) > 80) return onDismiss(item.id);
    event.currentTarget.style.transition = "";
    event.currentTarget.style.translate = "";
    event.currentTarget.style.opacity = "";
  };

  const finish = (run: () => void) => () => {
    run();
    onDismiss(item.id);
  };

  return (
    <Toast
      className="pointer-events-auto [touch-action:pan-y] transition-[opacity,translate] duration-200 starting:translate-y-2 starting:opacity-0 md:starting:-translate-y-2"
      title={item.title}
      description={item.description}
      tone={item.tone}
      icon={item.icon}
      onUndo={item.onUndo ? finish(item.onUndo) : undefined}
      action={item.action ? { ...item.action, onClick: finish(item.action.onClick) } : undefined}
      onDismiss={() => onDismiss(item.id)}
      timer={showTimer ? 1 : undefined}
      timerRef={bar}
      data-leaves={duration !== null ? "" : undefined}
      // Mouse only: a tap also reports "hover", which would hold the toast on a phone for good.
      onPointerEnter={(event) => event.pointerType === "mouse" && setHovered(true)}
      onPointerLeave={() => setHovered(false)}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerEnd}
      onPointerCancel={onPointerEnd}
      onFocus={() => setFocused(true)}
      onBlur={onBlur}
    />
  );
}
