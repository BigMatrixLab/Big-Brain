"use client";

import type { ReactNode } from "react";
import { RotateCcw } from "lucide-react";
import type { ApiError } from "@big-brain/api-client";
import { Button, LoadingRegion, Skeleton, SkeletonItem, SkeletonText } from "@big-brain/ui";
import type { ResourceResult } from "@/shared/data/use-resource";
import { routes } from "@/shared/nav/routes";
import { PageHeader, usePageTitle } from "@/shell/page-header";
import { PageError } from "@/shell/states";

export function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : "Something went wrong. Try again in a moment.";
}

export function InlineError({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 py-2">
      <span role="alert" className="type-ui text-danger">
        {message}
      </span>
      <Button size="sm" variant="secondary" icon={RotateCcw} onClick={onRetry}>
        Retry
      </Button>
    </div>
  );
}

/** The whole page failed: not found (also what a viewer gets for someone they may not open) or a server error. */
export function PersonError({ error, onRetry, canSeePeople }: { error: ApiError; onRetry: () => void; canSeePeople: boolean }) {
  return (
    <div className="bb-cq">
      <PageHeader title="Person" breadcrumbs={canSeePeople ? [{ label: "People", href: routes.people }] : undefined} />
      <PageError error={error} onRetry={onRetry} title={error.code === "not_found" ? "We could not find that person" : "Could not load this person"} />
    </div>
  );
}

export function PersonSkeleton({ canSeePeople }: { canSeePeople: boolean }) {
  usePageTitle("Person", { breadcrumbs: canSeePeople ? [{ label: "People", href: routes.people }] : undefined });
  return (
    <LoadingRegion label="Loading this person" className="bb-cq flex flex-col gap-5">
      <div className="flex flex-col gap-3">
        <Skeleton width={240} height={28} />
        <Skeleton width="35%" />
      </div>
      <div className="bb-split grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,360px)]">
        <div className="flex flex-col gap-5">
          <div className="flex items-center gap-4 rounded-card border border-separator bg-surface p-5">
            <Skeleton shape="avatar" width={56} />
            <SkeletonText lines={["40%", "60%"]} className="flex-1" />
          </div>
          <div className="flex flex-col gap-4 rounded-card border border-separator bg-surface p-5">
            <SkeletonText lines={["25%"]} />
            <SkeletonItem />
            <SkeletonItem />
          </div>
        </div>
        <div className="flex flex-col gap-4 rounded-card border border-separator bg-surface p-5">
          <SkeletonText lines={["30%"]} />
          <SkeletonItem />
          <SkeletonItem />
          <SkeletonItem />
        </div>
      </div>
    </LoadingRegion>
  );
}

/** A tab's data: skeleton while loading, the error with Retry, then the tab. */
export function TabData<T>({ resource, label, children }: { resource: ResourceResult<T>; label: string; children: (data: T) => ReactNode }) {
  if (resource.status === "loading") {
    return (
      <LoadingRegion label={`Loading ${label}`} className="flex flex-col gap-4 rounded-card border border-separator bg-surface p-5">
        <SkeletonText lines={["30%"]} />
        <SkeletonItem />
        <SkeletonItem />
        <SkeletonItem />
      </LoadingRegion>
    );
  }
  if (resource.status === "error") return <PageError error={resource.error} onRetry={resource.reload} title={`Could not load ${label}`} />;
  return <>{children(resource.data)}</>;
}
