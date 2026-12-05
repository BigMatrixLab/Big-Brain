"use client";

import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";

export interface PageCrumb {
  label: string;
  href: string;
}

export interface PageTitleState {
  /** Short page name for the toolbar and the browser tab. */
  title: string;
  /** Parent pages, top level first. The current page is not included. */
  breadcrumbs: PageCrumb[];
}

interface PageTitleContextValue {
  page: PageTitleState | null;
  setPage: (page: PageTitleState | null) => void;
  /** Toolbar element that page actions can be portalled into. */
  actionsSlot: HTMLElement | null;
  setActionsSlot: (el: HTMLElement | null) => void;
  /** Standard's context panel slot that a page can portal its own list into (Chat's conversations). */
  panelSlot: HTMLElement | null;
  setPanelSlot: (el: HTMLElement | null) => void;
}

const PageTitleContext = createContext<PageTitleContextValue | null>(null);

export function PageTitleProvider({ children }: { children: ReactNode }) {
  const [page, setPage] = useState<PageTitleState | null>(null);
  const [actionsSlot, setActionsSlot] = useState<HTMLElement | null>(null);
  const [panelSlot, setPanelSlot] = useState<HTMLElement | null>(null);
  const value = useMemo(
    () => ({ page, setPage, actionsSlot, setActionsSlot, panelSlot, setPanelSlot }),
    [page, actionsSlot, panelSlot],
  );
  useDocumentTitle(page?.title);
  return <PageTitleContext.Provider value={value}>{children}</PageTitleContext.Provider>;
}

/**
 * Keeps the browser tab title on "Title · Big-Matrix Ops". Next's metadata can write
 * the root title after the page's effect runs, so re-apply when <head> changes.
 */
function useDocumentTitle(title: string | undefined): void {
  useEffect(() => {
    if (title === undefined) return;
    const wanted = documentTitle(title);
    const apply = () => {
      if (document.title !== wanted) document.title = wanted;
    };
    apply();
    const observer = new MutationObserver(apply);
    observer.observe(document.head, { subtree: true, childList: true, characterData: true });
    return () => observer.disconnect();
  }, [title]);
}

/** The current page's title and breadcrumbs, for the toolbar. */
export function usePageTitleState(): PageTitleContextValue {
  const value = useContext(PageTitleContext);
  if (!value) throw new Error("usePageTitleState must be used inside the app shell");
  return value;
}

/**
 * The element in Standard's context panel (768px and up) that a page may portal
 * into, or null when the panel shows something else. FUI never shows the panel.
 */
export function usePanelSlot(): HTMLElement | null {
  return useContext(PageTitleContext)?.panelSlot ?? null;
}

export const APP_NAME = "Big-Matrix Ops";

/** "Projects · Big-Matrix Ops". */
export function documentTitle(title: string): string {
  return title ? `${title} · ${APP_NAME}` : APP_NAME;
}

/**
 * Sets the toolbar title, breadcrumbs and the browser tab title ("Title · Big-Matrix Ops")
 * without rendering anything. Most pages use `<PageHeader>` instead.
 */
export function usePageTitle(title: string, options: { breadcrumbs?: PageCrumb[] } = {}): void {
  const context = useContext(PageTitleContext);
  const setPage = context?.setPage;
  const crumbsKey = JSON.stringify(options.breadcrumbs ?? []);

  useEffect(() => {
    if (!setPage) {
      document.title = documentTitle(title);
      return;
    }
    setPage({ title, breadcrumbs: JSON.parse(crumbsKey) as PageCrumb[] });
    return () => setPage(null);
  }, [title, crumbsKey, setPage]);
}

export interface PageHeaderProps {
  /** The page's heading (h1). */
  title: ReactNode;
  /**
   * Short name for the toolbar and browser tab when `title` is not plain text
   * or is long (Home's greeting uses "Home"). Defaults to `title` when it is a string.
   */
  navTitle?: string;
  /** Parent pages, shown in the toolbar before the title: [{ label: "Projects", href: routes.projects }]. */
  breadcrumbs?: PageCrumb[];
  /**
   * One line under the title. A list (["Company and Lab", "Week 47", date])
   * is a readout: FUI shows each part as a segment, Standard joins them with "·".
   */
  description?: ReactNode | ReactNode[];
  /** A longer sentence under the description, across the header's full width (a project's description). */
  summary?: ReactNode;
  /** Buttons for the page: at most one Solid button per view. */
  actions?: ReactNode;
  /**
   * For full-height pages (Chat, Board): no visible heading in the page, the
   * title only shows in the toolbar, and `actions` move into the toolbar.
   * The h1 stays for screen readers.
   */
  compact?: boolean;
}

/**
 * The top of every page inside the shell. Sets the toolbar title and the
 * browser tab title, and renders the h1, a description and page actions.
 *
 *   <PageHeader title="Projects" description="Everything you are part of." actions={<Button variant="solid" icon={Plus}>New project</Button>} />
 */
export function PageHeader({ title, navTitle, breadcrumbs, description, summary, actions, compact = false }: PageHeaderProps) {
  const short = navTitle ?? (typeof title === "string" ? title : "");
  usePageTitle(short, { breadcrumbs });
  const context = useContext(PageTitleContext);
  const slot = context?.actionsSlot ?? null;

  if (compact) {
    return (
      <>
        <h1 className="bb-sr">{title}</h1>
        {actions && slot ? createPortal(<div className="flex items-center gap-2">{actions}</div>, slot) : null}
      </>
    );
  }

  const parts = Array.isArray(description) ? description.filter((part) => part !== null && part !== undefined && part !== false && part !== "") : null;

  // FUI draws the HUD parts in CSS: an accent block and cursor round the title, a scale line under the header.
  return (
    <header className="bb-pagehd mb-6 flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
      <div className="flex min-w-0 flex-col gap-1">
        <h1 className="bb-title bb-pagehd__title m-0 text-text">{title}</h1>
        {parts ? (
          parts.length > 0 ? (
            <ul className="bb-pagehd__readout" role="list">
              {parts.map((part, i) => (
                <li key={i}>{part}</li>
              ))}
            </ul>
          ) : null
        ) : description ? (
          <p className="bb-pagehd__desc bb-muted m-0 max-w-prose">{description}</p>
        ) : null}
      </div>
      {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
      {summary ? <p className="bb-pagehd__summary m-0 basis-full">{summary}</p> : null}
    </header>
  );
}
