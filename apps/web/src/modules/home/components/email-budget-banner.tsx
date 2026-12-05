"use client";

import { TriangleAlert } from "lucide-react";
import { Banner } from "@big-brain/ui";
import { api } from "@/shared/api/client";
import { useResource } from "@/shared/data/use-resource";
import { useViewer } from "@/shared/session/viewer";

/**
 * Home, Superadmins only: tells them when today's email budget is nearly used, so Instant activity emails
 * are going into the hourly digest. Renders nothing for anyone else, or when the budget is fine or fails to load.
 */
export function EmailBudgetBanner() {
  const { can } = useViewer();
  if (!can("superadmin")) return null;
  return <PausedBanner />;
}

function PausedBanner() {
  const settings = useResource(() => api.activityEmail.settings(), []);
  if (settings.status !== "ready" || !settings.data.budget.instantPaused) return null;
  return (
    <Banner tone="attention" icon={TriangleAlert} className="mb-6">
      <strong>Daily email limit nearly reached.</strong> Instant emails go into the hourly digest until midnight Dhaka time.
    </Banner>
  );
}
