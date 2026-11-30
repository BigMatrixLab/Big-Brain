"use client";

import { Clock, History, User } from "lucide-react";
import type { AuditEntry, Page } from "@big-brain/types";
import { formatDateTime, formatRelative } from "@big-brain/shared";
import { EmptyState, LoadingRegion, Panel, SkeletonText, cx } from "@big-brain/ui";
import type { ResourceResult } from "@/shared/data/use-resource";
import { routes } from "@/shared/nav/routes";
import { AuditActionLabel } from "@/modules/audit/components/audit-parts";
import { ROW_LINK, ViewAllLink } from "@/modules/dashboards/components/pieces";
import { MetaChip } from "@/modules/logbook/components/meta-chip";
import { InlineError } from "./profile-parts";

export function ActivityPanel({ activity }: { activity: ResourceResult<Page<AuditEntry>> }) {
  return (
    <Panel
      title="Recent activity"
      icon={History}
      actions={<ViewAllLink href={routes.audit} label="View all of the audit log" />}
      bodyClassName="standard:px-1.5 standard:py-1.5"
    >
      {activity.status === "loading" ? (
        <LoadingRegion label="Loading recent activity" className="flex flex-col gap-3 py-2">
          <SkeletonText lines={["70%", "50%"]} />
          <SkeletonText lines={["60%", "40%"]} />
        </LoadingRegion>
      ) : activity.status === "error" ? (
        <InlineError message={activity.error.message} onRetry={activity.reload} />
      ) : activity.data.items.length === 0 ? (
        <EmptyState icon={History} title="No audited activity" headingLevel={4}>
          Role changes, resets and sign-outs for this person show here.
        </EmptyState>
      ) : (
        <ul className="m-0 flex list-none flex-col p-0" aria-label="Recent activity">
          {activity.data.items.map((entry) => (
            <li key={entry.id} className={cx(ROW_LINK, "items-start")}>
              <span className="flex min-w-0 flex-1 flex-col gap-1.5">
                <AuditActionLabel entry={entry} className="bb-row__title type-ui font-semibold" />
                <span className="bb-row__meta bb-muted type-meta">{entry.details}</span>
                <span className="flex flex-wrap gap-1">
                  <MetaChip icon={Clock}>
                    <time dateTime={entry.at} title={formatDateTime(entry.at)}>
                      {formatRelative(entry.at)}
                    </time>
                  </MetaChip>
                  <MetaChip icon={User}>{entry.actor.name}</MetaChip>
                </span>
              </span>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}
