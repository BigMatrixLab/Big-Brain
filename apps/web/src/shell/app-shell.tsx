"use client";

import { Suspense, useEffect, useMemo, useRef, type ReactNode } from "react";
import type { Person } from "@big-brain/types";
import { useRouter } from "next/navigation";
import { CircleAlert, RotateCcw } from "lucide-react";
import { Button, EmptyState, LoadingRegion, Skeleton, ToastProvider } from "@big-brain/ui";
import { MockPanel } from "@/dev/mock-panel";
import { VoiceDock } from "@/modules/voice/components/voice-dock";
import { VoiceOverlays } from "@/modules/voice/components/voice-overlays";
import { VoiceProvider } from "@/modules/voice/components/voice-provider";
import { api } from "@/shared/api/client";
import { useResource } from "@/shared/data/use-resource";
import { FileViewerProvider } from "@/shared/files/file-viewer-provider";
import { navFor, routes } from "@/shared/nav/routes";
import { PeopleLinksProvider } from "@/shared/people/people-links";
import { useViewer, useViewerResource, ViewerProvider } from "@/shared/session/viewer";
import { CommandMenu } from "./command-menu";
import { ContextPanel } from "./context-panel";
import { EntityFilterProvider } from "./entity-filter";
import { useInAppLinks } from "./in-app-links";
import { NavDataProvider } from "./nav-data";
import { NotificationPanel } from "./notification-panel";
import { PageTitleProvider } from "./page-header";
import { Rail } from "./rail";
import { StandardFloatingDock } from "./standard-floating-dock";
import { ShellProvider } from "./shell-context";
import { ShortcutsDialog, useGlobalShortcuts } from "./shortcuts";
import { Sidebar } from "./sidebar";
import { SignInPrompts } from "./sign-in-prompts";
import { PageSkeleton } from "./states";
import { MoreSheet, TabBar } from "./tab-bar";
import { Toolbar } from "./toolbar";

/**
 * The frame around every signed-in page: loads the viewer, then shows the
 * sidebar (tab bar on phones), toolbar, page content and the shell's overlays.
 */
export function AppShell({ children }: { children: ReactNode }) {
  const session = useResource(() => api.auth.session(), []);
  const resource = useViewerResource();
  const router = useRouter();
  useInAppLinks();
  const signedOut = session.status === "ready" && !session.data.signedIn;
  // Keep the last signed-in person while reloading (the mock panel switching
  // viewer or scenario), so the frame does not flash and pages keep their state.
  const last = useRef<Person | null>(null);
  if (resource.status === "ready") last.current = resource.data;
  const viewer = resource.status === "ready" ? resource.data : last.current;
  const unauthenticated = signedOut || (resource.status === "error" && resource.error.code === "unauthenticated");

  useEffect(() => {
    if (!unauthenticated) return;
    const here = `${window.location.pathname}${window.location.search}`;
    const next = here === "/" ? "" : `?next=${encodeURIComponent(here)}`;
    router.replace(`${routes.signIn}${next}`);
  }, [unauthenticated, router]);

  if (unauthenticated || (!viewer && resource.status === "loading")) return <ShellSkeleton />;
  if (!viewer) {
    return (
      <>
        <ShellError message={resource.error?.message ?? "Something went wrong."} onRetry={resource.reload} />
        <MockPanel />
      </>
    );
  }

  return (
    <ViewerProvider viewer={viewer} reload={resource.reload}>
      <ToastProvider>
        <ShellProvider>
          <VoiceProvider>
            <EntityFilterProvider>
              <PageTitleProvider>
                <PeopleLinksProvider>
                  <FileViewerProvider><Frame>{children}</Frame></FileViewerProvider>
                </PeopleLinksProvider>
              </PageTitleProvider>
            </EntityFilterProvider>
          </VoiceProvider>
        </ShellProvider>
      </ToastProvider>
    </ViewerProvider>
  );
}

function SkipLink() {
  return (
    <a
      href="#content"
      className="bb-btn bb-btn--secondary fixed top-3 left-3 z-[80] -translate-y-20 focus-visible:translate-y-0 focus:translate-y-0"
    >
      Skip to content
    </a>
  );
}

function Frame({ children }: { children: ReactNode }) {
  const { viewer } = useViewer();
  const nav = useMemo(() => navFor(viewer), [viewer]);
  useGlobalShortcuts(nav);

  return (
    <NavDataProvider>
      {/* From tablets up the page scrolls inside <main>, below the top bar, so the scrollbar starts under it
          (bb-frame* in component-overrides.css). Phones keep the window scroll for the browser's own bars.
          Standard on 768px and up: the ink rail, the context panel and the page on a glass canvas (bb-canvas). */}
      <div className="bb-frame flex min-h-dvh bg-bg fui:bg-transparent standard:bg-transparent">
        <SkipLink />
        <Sidebar nav={nav} />
        <Rail nav={nav} />
        <ContextPanel nav={nav} />
        <div className="bb-frame__col bb-canvas flex min-w-0 flex-1 flex-col">
          <Toolbar />
          <main id="content" tabIndex={-1} className="bb-frame__main w-full min-w-0 flex-1 px-4 pt-6 pb-28 outline-none sm:px-6 md:px-8 md:pt-8 md:pb-10">
            <Suspense fallback={<PageSkeleton />}>{children}</Suspense>
          </main>
        </div>
        <VoiceDock placement="phone" />
        <StandardFloatingDock />
        <TabBar nav={nav} />
        <MoreSheet nav={nav} />
        <VoiceOverlays />
        <CommandMenu />
        <NotificationPanel />
        <ShortcutsDialog />
        <SignInPrompts />
        <MockPanel trigger="menu" />
      </div>
    </NavDataProvider>
  );
}

/** Full-page loading state while the signed-in person loads. */
function ShellSkeleton() {
  return (
    <LoadingRegion label="Loading Big-Matrix Ops" className="flex min-h-dvh bg-bg fui:bg-transparent standard:bg-transparent">
      <div className="bb-sidebar hidden h-dvh shrink-0 gap-3 md:flex">
        <div className="flex items-center gap-2 px-2.5 pb-4">
          <Skeleton shape="tile" width={24} />
          <Skeleton width={90} />
        </div>
        {[70, 60, 80, 55, 75, 65].map((w, i) => (
          <div key={i} className="flex items-center gap-2.5 px-2.5 py-1.5">
            <Skeleton shape="tile" width={18} />
            <Skeleton width={`${w}%`} />
          </div>
        ))}
      </div>
      <div className="flex min-w-0 flex-1 flex-col">
        <div className="bb-statusbar gap-3">
          <Skeleton width={120} height={16} />
          <span className="bb-statusbar__spacer" />
          <Skeleton shape="avatar" width={28} />
          <Skeleton shape="avatar" width={28} />
        </div>
        <div className="w-full min-w-0 px-4 pt-6 sm:px-6 md:px-8 md:pt-8">
          <PageSkeleton label="Loading Big-Matrix Ops" />
        </div>
      </div>
    </LoadingRegion>
  );
}

/** The viewer could not load, so nothing else can. */
function ShellError({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <main className="flex min-h-dvh items-center justify-center bg-bg p-4">
      <h1 className="bb-sr">Big-Matrix Ops</h1>
      <div className="w-full max-w-md">
        <EmptyState
          alert
          icon={CircleAlert}
          title="Could not open Big-Matrix Ops"
          className="bb-empty--danger"
          headingLevel={2}
          panel
          action={
            <Button variant="solid" icon={RotateCcw} onClick={onRetry}>
              Retry
            </Button>
          }
        >
          {message}
        </EmptyState>
      </div>
    </main>
  );
}
