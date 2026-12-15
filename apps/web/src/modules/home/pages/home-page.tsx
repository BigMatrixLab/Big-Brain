"use client";

import { useState } from "react";
import { formatDate, greeting } from "@big-brain/shared";
import { LoadingRegion, Skeleton, SkeletonItem, SkeletonText } from "@big-brain/ui";
import { api } from "@/shared/api/client";
import { useResource } from "@/shared/data/use-resource";
import { useViewer } from "@/shared/session/viewer";
import { firstName } from "@/shared/utils/names";
import { PageHeader } from "@/shell/page-header";
import { PageError } from "@/shell/states";
import { OffTodayPanel } from "@/modules/leave/components/off-today";
import { ApprovalsPanel } from "../components/approvals-panel";
import { LogBookPanel, MeetingsPanel, MyCardsPanel, RecentNotifications } from "../components/home-panels";

/**
 * Home (HANDOFF.md page 6), for everyone: greeting, this week's log, my cards,
 * meetings, approvals (Superadmin) and the newest notifications.
 */
export default function HomePage() {
  const { viewer } = useViewer();
  const [now] = useState(() => Date.now());
  const home = useResource(() => api.dashboard.home(), []);

  return (
    <>
      <PageHeader title={`${greeting(now)}, ${firstName(viewer.name)}`} navTitle="Home" description={[formatDate(now)]} />
      {home.status === "loading" ? (
        <HomeSkeleton withLog={!viewer.logBookExempt} />
      ) : home.status === "error" ? (
        <PageError error={home.error} onRetry={home.reload} title="Could not load your Home" />
      ) : (
        // bb-home scopes Home's Standard look (v4/home.css); FUI has no rule for it.
        <div className="bb-home flex flex-col gap-6">
          {/* Each column keeps its own height: a card never grows or shrinks to match the one beside it. */}
          <div className="bb-home__grid grid grid-cols-1 items-start gap-6 lg:grid-cols-3">
            <div className="bb-home__main flex min-w-0 flex-col gap-6 lg:col-span-2">
              <MyCardsPanel cards={home.data.myCards} now={now} />
              {home.data.logBook ? <LogBookPanel log={home.data.logBook} /> : null}
              <MeetingsPanel today={home.data.meetingsToday} upcoming={home.data.meetingsUpcoming} now={now} />
            </div>
            <div className="flex min-w-0 flex-col gap-6">
              {home.data.approvals ? <ApprovalsPanel approvals={home.data.approvals} now={now} /> : null}
              <OffTodayPanel />
              <RecentNotifications />
            </div>
          </div>
        </div>
      )}
    </>
  );
}

function HomeSkeleton({ withLog }: { withLog: boolean }) {
  return (
    <LoadingRegion label="Loading your Home" className="flex flex-col gap-6">
      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-3">
        <div className="flex flex-col gap-6 lg:col-span-2">
          <div className="flex flex-col gap-5 rounded-card border border-separator bg-surface p-4">
            <SkeletonText lines={["25%"]} />
            {[0, 1, 2, 3].map((i) => (
              <SkeletonItem key={i} />
            ))}
          </div>
          {withLog ? <Skeleton shape="block" height={132} /> : null}
          <Skeleton shape="block" height={220} />
        </div>
        <div className="flex flex-col gap-5 rounded-card border border-separator bg-surface p-4">
          <SkeletonText lines={["40%"]} />
          {[0, 1, 2, 3, 4].map((i) => (
            <SkeletonItem key={i} leading="avatar" />
          ))}
        </div>
      </div>
    </LoadingRegion>
  );
}
