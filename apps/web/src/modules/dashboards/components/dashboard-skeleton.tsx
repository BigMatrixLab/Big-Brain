"use client";

import { FolderKanban } from "lucide-react";
import { LoadingRegion, Skeleton, SkeletonItem, StatCard } from "@big-brain/ui";

export function DashboardSkeleton() {
  return (
    <LoadingRegion label="Loading the dashboard" className="bb-cq flex flex-col gap-8">
      <div className="bb-statgrid grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-3 xl:grid-cols-5">
        {["Active projects", "Overdue cards", "Log Book this week", "Meetings", "Team"].map((label) => (
          <StatCard key={label} label={label} value="" icon={FolderKanban} loading />
        ))}
      </div>
      <div className="flex flex-col gap-5 rounded-card border border-separator bg-surface p-4">
        {[0, 1, 2, 3].map((i) => (
          <SkeletonItem key={i} leading="avatar" />
        ))}
      </div>
      <div className="bb-split grid grid-cols-1 gap-6 xl:grid-cols-3">
        <Skeleton shape="block" height={260} className="xl:col-span-2" />
        <Skeleton shape="block" height={260} />
      </div>
    </LoadingRegion>
  );
}
