"use client";

import { createContext, useContext, useEffect, useId, useRef, useState, useSyncExternalStore, type KeyboardEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";
import { cx, useExitAnimation } from "@big-brain/ui";
import { useThemeName } from "@/shared/theme/theme-provider";

/** The sheet's action bar, where SheetActions puts its buttons in Standard. Null outside a sheet. */
const ActionSlot = createContext<HTMLDivElement | null>(null);

/**
 * A sheet's main actions (Approve, Decline, Edit, Download...). Both themes move them to the bar pinned at the
 * bottom of the sheet, so they stay in reach however long the sheet is; each theme styles the bar its own way.
 * Outside a ThemeProvider (tests) they stay where they are written.
 * The children move as they are (one copy in the page), so give a submit button `form=` when its form stays behind.
 */
export function SheetActions({ children }: { children: ReactNode }) {
  const slot = useContext(ActionSlot);
  const theme = useThemeName();
  if (slot && (theme === "standard" || theme === "fui")) return createPortal(children, slot);
  return <>{children}</>;
}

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
 * close it, focus returns to the opener. On phones every side sheet opens
 * from the bottom. Used by the notification panel and
 * the phone "More" menu. No `bb-` component exists for it yet; it borrows the
 * modal backdrop and token utilities.
 */
export function Sheet({ open, onClose, title, side = "right", headerActions, children, footer, className }: SheetProps) {
  const isClient = useIsClient();
  const titleId = useId();
  const [actionSlot, setActionSlot] = useState<HTMLDivElement | null>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  // Slides out the way it came in, however it closes. Opening is CSS (.bb-sheet).
  useExitAnimation(rootRef, open && isClient);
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
      ref={rootRef}
      data-bb-overlay=""
      className="bb-modal-backdrop bb-sheet-backdrop fixed inset-0 z-50 block rounded-none p-0"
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
        // Where it sits and how it moves is in the theme CSS (.bb-sheet--right,
        // .bb-sheet--bottom): a side sheet on wider screens, a bottom sheet on phones.
        className={cx("bb-sheet fixed flex flex-col text-text shadow-sheet outline-none fui:border-accent", `bb-sheet--${side}`, className)}
      >
        <span aria-hidden className="bb-sheet__grip" />
        {/* bb-sheet__head, __body and __foot: hooks for each theme's sheet styles. */}
        <div className="bb-sheet__head flex items-center justify-between gap-3 border-b border-separator px-4 py-3">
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
        <ActionSlot.Provider value={actionSlot}>
          <div className="bb-sheet__body min-h-0 flex-1 overflow-y-auto">{children}</div>
        </ActionSlot.Provider>
        {footer ? <div className="bb-sheet__foot border-t border-separator px-4 py-3">{footer}</div> : null}
        {/* SheetActions fill this in Standard; empty (and hidden) otherwise. */}
        <div ref={setActionSlot} className="bb-sheet__foot bb-sheet__actions border-t border-separator px-4 py-3 empty:hidden" />
      </div>
    </div>,
    document.body,
  );
}
