"use client";

import { useEffect, useId, useRef, useSyncExternalStore, type KeyboardEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";
import { cx } from "@big-brain/ui";

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

function focusables(root: HTMLElement): HTMLElement[] {
  return Array.from(root.querySelectorAll<HTMLElement>(FOCUSABLE)).filter((el) => el.getClientRects().length > 0);
}

const noop = () => () => {};
function useIsClient(): boolean {
  return useSyncExternalStore(noop, () => true, () => false);
}

export interface SheetProps {
  open: boolean;
  onClose: () => void;
  /** Heading of the sheet; also its accessible name. */
  title: ReactNode;
  /** `right` slides in from the side (notifications); `bottom` rises from the bottom (phone menus). */
  side?: "right" | "bottom";
  /** Buttons in the header, before the close button. */
  headerActions?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
  className?: string;
}

/**
 * A side or bottom sheet: modal, focus kept inside, Escape and the backdrop
 * close it, focus returns to the opener. Used by the notification panel and
 * the phone "More" menu. It borrows the modal backdrop; Standard styles the
 * panel through `bb-sheet` (v4/overlays.css), FUI through token utilities.
 */
export function Sheet({ open, onClose, title, side = "right", headerActions, children, footer, className }: SheetProps) {
  const isClient = useIsClient();
  const titleId = useId();
  const panelRef = useRef<HTMLDivElement>(null);
  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  });

  useEffect(() => {
    if (!open) return;
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const panel = panelRef.current;
    if (panel) (panel.querySelector<HTMLElement>("[data-autofocus]") ?? focusables(panel)[0] ?? panel).focus();
    const body = document.body;
    const saved = body.style.overflow;
    body.style.overflow = "hidden";
    return () => {
      body.style.overflow = saved;
      if (opener?.isConnected) opener.focus();
    };
  }, [open]);

  if (!open || !isClient) return null;

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === "Escape") {
      event.stopPropagation();
      onCloseRef.current();
      return;
    }
    if (event.key !== "Tab" || !panelRef.current) return;
    const items = focusables(panelRef.current);
    const first = items[0];
    const last = items[items.length - 1];
    if (!first || !last) return;
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  };

  return createPortal(
    <div
      data-bb-overlay=""
      className="bb-modal-backdrop fixed inset-0 z-50 block rounded-none p-0"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) {
          event.preventDefault();
          onCloseRef.current();
        }
      }}
    >
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        onKeyDown={onKeyDown}
        className={cx(
          // Standard floats a glass panel 8px from the edges (bb-sheet in v4/overlays.css); FUI keeps the solid edge panel.
          "bb-sheet fixed flex flex-col fui:bg-surface text-text fui:shadow-sheet outline-none transition-[translate,opacity] duration-200 fui:border-accent standard:rounded-sheet",
          side === "right"
            ? "bb-sheet--right inset-y-0 right-0 w-full max-w-[420px] fui:border-l border-separator starting:translate-x-6 starting:opacity-0 standard:inset-y-2 standard:right-2 standard:w-[calc(100%-16px)]"
            : "bb-sheet--bottom inset-x-0 bottom-0 max-h-[85dvh] rounded-t-sheet fui:border-t border-separator pb-[env(safe-area-inset-bottom)] starting:translate-y-6 starting:opacity-0 standard:inset-x-2 standard:bottom-2",
          className,
        )}
      >
        <div className="flex items-center justify-between gap-3 border-b border-separator px-4 py-3">
          <h2 id={titleId} className="bb-section min-w-0 truncate">
            {title}
          </h2>
          <div className="flex shrink-0 items-center gap-1">
            {headerActions}
            <button
              type="button"
              className="bb-btn bb-btn--icon bb-btn--ghost bb-btn--sm"
              aria-label="Close"
              title="Close"
              onClick={() => onCloseRef.current()}
            >
              <X className="bb-ico" aria-hidden />
            </button>
          </div>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto">{children}</div>
        {footer ? <div className="border-t border-separator px-4 py-3">{footer}</div> : null}
      </div>
    </div>,
    document.body,
  );
}
