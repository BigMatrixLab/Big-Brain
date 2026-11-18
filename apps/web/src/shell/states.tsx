"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { CircleAlert, House, Lock, RotateCcw, SearchX, WifiOff } from "lucide-react";
import type { ApiError } from "@big-brain/api-client";
import type { Level } from "@big-brain/types";
import { Button, EmptyState, LoadingRegion, Skeleton, SkeletonItem, SkeletonText } from "@big-brain/ui";
import { routes } from "@/shared/nav/routes";
import { useViewer } from "@/shared/session/viewer";

/** Solid "Go to Home" link, styled as a button. */
function HomeLink({ variant = "solid" }: { variant?: "solid" | "secondary" }) {
  return (
    <Link href={routes.home} className={`bb-btn bb-btn--${variant}`}>
      <House className="bb-ico" aria-hidden />
      Go to Home
    </Link>
  );
}

export interface NoAccessProps {
  /** Replaces the default line under the title. */
  children?: ReactNode;
  /** 1 when it is the whole page (the default); 2 under a page header that already has the h1. */
  headingLevel?: 1 | 2;
}

/** A page the person may not open. The API refuses it too; this only explains. */
export function NoAccess({ children, headingLevel = 1 }: NoAccessProps) {
  return (
    <div className="flex justify-center py-10">
      <EmptyState icon={Lock} title="You do not have access to this page" headingLevel={headingLevel} action={<HomeLink />} panel className="w-full max-w-lg">
        {children ?? "It is limited to certain roles. Ask a Superadmin if you need it for your work."}
      </EmptyState>
    </div>
  );
}

export interface PageErrorProps {
  /** The error from useResource or useAction. */
  error: Pick<ApiError, "code" | "message">;
  /** Loads again. Shows the Retry button. */
  onRetry?: () => void;
  /** What could not load: "Could not load your projects". */
  title?: string;
}

/**
 * A page or section that failed to load: what happened and Retry.
 * A `forbidden` error shows the no-access state instead; `not_found` says so plainly.
 */
export function PageError({ error, onRetry, title }: PageErrorProps) {
  // Like the other errors, it sits under the page header, which holds the page's one h1.
  if (error.code === "forbidden") return <NoAccess headingLevel={2}>{error.message}</NoAccess>;
  const notFound = error.code === "not_found";
  const offline = error.code === "network_error";
  return (
    <div className="flex justify-center py-10">
      <EmptyState
        alert
        icon={notFound ? SearchX : offline ? WifiOff : CircleAlert}
        title={title ?? (notFound ? "We could not find that" : offline ? "You are offline" : "Could not load this page")}
        headingLevel={2}
        panel
        className="bb-empty--danger w-full max-w-lg"
        action={
          notFound ? (
            <HomeLink variant="secondary" />
          ) : onRetry ? (
            <Button icon={RotateCcw} onClick={onRetry}>
              Retry
            </Button>
          ) : undefined
        }
      >
        {error.message}
      </EmptyState>
    </div>
  );
}

export interface PageSkeletonProps {
  /** For screen readers: "Loading projects". */
  label?: string;
}

/** Generic page loading state: heading, a row of cards and a list. Pages may draw closer skeletons. */
export function PageSkeleton({ label = "Loading page" }: PageSkeletonProps) {
  return (
    <LoadingRegion label={label} className="flex flex-col gap-6">
      <div className="flex flex-col gap-3">
        <Skeleton width={220} height={28} />
        <Skeleton width="45%" />
      </div>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <Skeleton shape="block" height={104} />
        <Skeleton shape="block" height={104} />
        <Skeleton shape="block" height={104} className="hidden sm:block" />
      </div>
      <div className="flex flex-col gap-5 rounded-card border border-separator bg-surface p-4">
        <SkeletonText lines={["30%"]} />
        {[0, 1, 2, 3].map((i) => (
          <SkeletonItem key={i} />
        ))}
      </div>
    </LoadingRegion>
  );
}

export interface RequireLevelProps {
  /** Lowest level that may open the page. */
  level: Level;
  children: ReactNode;
  /** Shown instead of the no-access state, for sections inside a page (often `null`). */
  fallback?: ReactNode;
}

/**
 * Renders children only for people with at least `level`; otherwise the
 * no-access state. Hiding is a courtesy: the API enforces every permission.
 *
 *   <RequireLevel level="admin"><TeamLogBookPage /></RequireLevel>
 */
export function RequireLevel({ level, children, fallback }: RequireLevelProps) {
  const { can } = useViewer();
  if (can(level)) return <>{children}</>;
  return <>{fallback !== undefined ? fallback : <NoAccess />}</>;
}
