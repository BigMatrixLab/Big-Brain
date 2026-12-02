"use client";

import { useState } from "react";
import { formatDate, logWeekNumber } from "@big-brain/shared";
import { api } from "@/shared/api/client";
import { useResource } from "@/shared/data/use-resource";
import { useEntityFilter } from "@/shell/entity-filter";
import { PageHeader } from "@/shell/page-header";
import { PageError, RequireLevel } from "@/shell/states";
import { useClientLinkClick } from "../components/client-links";
import { scopeName } from "../lib/scope-name";
import { DashboardBody } from "../components/dashboard-body";
import { DashboardSkeleton } from "../components/dashboard-skeleton";

/** Entity dashboard (HANDOFF.md page 7). Admins and Superadmins; finance parts for Superadmins only. */
export default function DashboardPage() {
  return (
    <RequireLevel level="admin">
      <EntityDashboardView />
    </RequireLevel>
  );
}

function EntityDashboardView() {
  const { entity } = useEntityFilter();
  const [now] = useState(() => Date.now());
  const dashboard = useResource(() => api.dashboard.entity({ entity }), [entity]);
  const onClick = useClientLinkClick();
  const week = dashboard.status === "ready" ? logWeekNumber(dashboard.data.stats.logBook.weekId) : null;

  return (
    <div onClick={onClick}>
      <PageHeader
        title="Dashboard"
        description={[scopeName(entity), week ? `Week ${week}` : null, formatDate(now)]}
      />
      {dashboard.status === "loading" ? (
        <DashboardSkeleton />
      ) : dashboard.status === "error" ? (
        <PageError error={dashboard.error} onRetry={dashboard.reload} title="Could not load the dashboard" />
      ) : (
        <DashboardBody data={dashboard.data} now={now} />
      )}
    </div>
  );
}
