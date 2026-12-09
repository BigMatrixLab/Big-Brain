"use client";

import {
  useEffect,
  useId,
  useRef,
  useSyncExternalStore,
  type KeyboardEvent as ReactKeyboardEvent,
  type MouseEvent as ReactMouseEvent,
  type ReactNode,
  type RefObject,
} from "react";
import { createPortal } from "react-dom";
import type { LucideIcon } from "lucide-react";
import { TriangleAlert, X } from "lucide-react";
import { cx } from "../lib/cx";
import { getFocusable, useIsClient, useScrollLock } from "./dom";
import { useExitAnimation } from "./exit";
import { tileStyle, type TileTone } from "./tone";

const PHONE = "(max-width: 639px)";
const subscribePhone = (onChange: () => void) => {
  const query = window.matchMedia(PHONE);
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
};

/** Below 640px, as the theme CSS breakpoint for sheets. False on the server and before hydration. */
function usePhone(): boolean {
  return useSyncExternalStore(
    subscribePhone,
    () => window.matchMedia(PHONE).matches,
    () => false,
  );
}

export interface ModalProps {
  open: boolean;
  /** Called by Escape, the close button, and (for dialogs) a click on the backdrop. */
  onClose: () => void;
  /** Says what will happen: "Deactivate Farhan's account?" */
  title: ReactNode;
  /**
   * `dialog` for short tasks. `alertdialog` for confirming what cannot be undone:
   * danger title, no close button, and a backdrop click does not close it.
   */
  role?: "dialog" | "alertdialog";
  icon?: LucideIcon;
  /** Tile colour. Defaults to accent, or danger for an alert dialog. */
  iconTone?: TileTone;
  /** Body: one or two sentences on the consequence, including what is kept. */
  children?: ReactNode;
  /** Buttons, cancel first and the main action last. */
  footer?: ReactNode;
  /**
   * Element to focus first. Defaults to an element marked `data-autofocus`,
   * then the first focusable control that is not a Danger or Solid button.
   */
  initialFocus?: RefObject<HTMLElement | null>;
  /** Label of the close button in dialogs. */
  closeLabel?: string;
  className?: string;
}

/** Modal and alert dialog. Spec: design/components/standard/Modal. */
export function Modal({
  open,
  onClose,
  title,
  role = "dialog",
  icon,
  iconTone,
  children,
  footer,
  initialFocus,
  closeLabel = "Close",
  className,
}: ModalProps) {
  const isClient = useIsClient();
  const id = useId();
  const titleId = `${id}-title`;
  const bodyId = `${id}-body`;
  const sheetRef = useRef<HTMLDivElement>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const pressedOnBackdrop = useRef(false);
  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  });
  const isAlert = role === "alertdialog";
  const phone = usePhone();

  useScrollLock(open);
  // Fades and slides out on close (a bottom sheet on phones); opening is CSS.
  useExitAnimation(rootRef, open && isClient);

  // Focus the safest control on open; give focus back to the opener on close.
  useEffect(() => {
    if (!open || !isClient) return;
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const sheet = sheetRef.current;
    if (sheet) {
      const target =
        initialFocus?.current ??
        sheet.querySelector<HTMLElement>("[data-autofocus]") ??
        getFocusable(sheet).find((el) => !el.matches(".bb-btn--danger, .bb-btn--solid")) ??
        sheet;
      target.focus();
    }
    return () => {
      if (opener && opener.isConnected) opener.focus();
    };
    // initialFocus is read once per opening on purpose.
  }, [open, isClient]);

  // Keep focus inside while open, even if something outside grabs it.
  useEffect(() => {
    if (!open) return;
    const onFocusIn = (event: FocusEvent) => {
      const sheet = sheetRef.current;
      const target = event.target as Node | null;
      if (!sheet || !target || sheet.contains(target)) return;
      // A later overlay (a toast, a menu) may take focus; only pull back from the page.
      if (target instanceof Element && target.closest("[data-bb-overlay]")) return;
      (getFocusable(sheet)[0] ?? sheet).focus();
    };
    document.addEventListener("focusin", onFocusIn);
    return () => document.removeEventListener("focusin", onFocusIn);
  }, [open]);

  if (!open || !isClient) return null;

  const onKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    if (event.key === "Escape") {
      event.stopPropagation();
      onCloseRef.current();
      return;
    }
    if (event.key !== "Tab") return;
    const sheet = sheetRef.current;
    if (!sheet) return;
    const focusable = getFocusable(sheet);
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (!first || !last) {
      event.preventDefault();
      sheet.focus();
      return;
    }
    const active = document.activeElement;
    if (event.shiftKey && (active === first || active === sheet)) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && active === last) {
      event.preventDefault();
      first.focus();
    }
  };

  // Close only when both press and release land on the backdrop, so a drag
  // that starts inside the sheet (selecting text) does not close it.
  const onBackdropDown = (event: ReactMouseEvent<HTMLDivElement>) => {
    pressedOnBackdrop.current = event.target === event.currentTarget;
    // Keep focus inside the sheet; otherwise it drops to <body> and Escape stops working.
    if (pressedOnBackdrop.current) event.preventDefault();
  };
  const onBackdropClick = (event: ReactMouseEvent<HTMLDivElement>) => {
    if (!isAlert && pressedOnBackdrop.current && event.target === event.currentTarget) onCloseRef.current();
    pressedOnBackdrop.current = false;
  };

  const Icon = icon ?? (isAlert ? TriangleAlert : undefined);
  const tone = iconTone ?? (isAlert ? "danger" : "accent");

  // Phones: the same bottom sheet as Notifications (the app's Sheet): grip, a plain header with the title and the
  // close cross, the body scrolling under it and the buttons at the foot. Same focus, Escape and backdrop rules.
  if (phone) {
    return createPortal(
      <div
        ref={rootRef}
        data-bb-overlay=""
        className="bb-modal-backdrop bb-sheet-backdrop fixed inset-0 z-50 block rounded-none p-0"
        onMouseDown={onBackdropDown}
        onClick={onBackdropClick}
      >
        <div
          ref={sheetRef}
          role={role}
          aria-modal="true"
          aria-labelledby={titleId}
          aria-describedby={children ? bodyId : undefined}
          tabIndex={-1}
          className={cx(
            "bb-sheet bb-sheet--bottom bb-modal-sheet fixed flex flex-col text-text shadow-sheet outline-none fui:border-accent",
            isAlert && "bb-modal-sheet--alert",
            className,
          )}
          onKeyDown={onKeyDown}
        >
          <span aria-hidden className="bb-sheet__grip" />
          <div className="bb-sheet__head flex items-center justify-between gap-3 border-b border-separator px-4 py-3">
            <h2 id={titleId} className="bb-section min-w-0">
              {title}
            </h2>
            {isAlert ? null : (
              <button
                type="button"
                className="bb-btn bb-btn--icon bb-btn--ghost bb-btn--sm shrink-0"
                aria-label={closeLabel}
                title={closeLabel}
                onClick={() => onCloseRef.current()}
              >
                <X className="bb-ico" aria-hidden />
              </button>
            )}
          </div>
          {children ? (
            <div id={bodyId} className="bb-sheet__body bb-modal-sheet__body min-h-0 flex-1 overflow-y-auto">
              {children}
            </div>
          ) : null}
          {footer ? <div className="bb-sheet__foot bb-modal-sheet__foot border-t border-separator px-4 py-3">{footer}</div> : null}
        </div>
      </div>,
      document.body,
    );
  }

  return createPortal(
    <div
      ref={rootRef}
      data-bb-overlay=""
      className="bb-modal-backdrop fixed inset-0 z-50 items-center overflow-y-auto rounded-none p-4 sm:p-8"
      onMouseDown={onBackdropDown}
      onClick={onBackdropClick}
    >
      <div
        ref={sheetRef}
        role={role}
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={children ? bodyId : undefined}
        tabIndex={-1}
        className={cx("bb-modal bb-cut my-auto outline-none", isAlert && "bb-modal--alert", className)}
        onKeyDown={onKeyDown}
      >
        <div className="bb-modal__head">
          <span className="flex min-w-0 items-center gap-3 standard:flex-col standard:items-start standard:gap-4">
            {Icon ? (
              <span className="bb-icon-tile" style={tileStyle(tone)} data-tone={tone} aria-hidden>
                <Icon className="bb-ico" aria-hidden />
              </span>
            ) : null}
            <h2 id={titleId} className="bb-section">
              {title}
            </h2>
          </span>
          {isAlert ? null : (
            <button
              type="button"
              className="bb-btn bb-btn--icon bb-btn--ghost bb-btn--sm"
              aria-label={closeLabel}
              title={closeLabel}
              onClick={() => onCloseRef.current()}
            >
              <X className="bb-ico" aria-hidden />
            </button>
          )}
        </div>
        {children ? (
          <div id={bodyId} className="bb-modal__body">
            {children}
          </div>
        ) : null}
        {footer ? <div className="bb-modal__foot flex-wrap">{footer}</div> : null}
      </div>
    </div>,
    document.body,
  );
}
