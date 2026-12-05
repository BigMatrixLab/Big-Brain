"use client";

import { CalendarCheck, History } from "lucide-react";
import type { LeaveBalance, LeaveRequest } from "@big-brain/types";
import { leaveDaysLabel } from "@big-brain/shared";
import { EmptyState, Panel, cx } from "@big-brain/ui";
import { api } from "@/shared/api/client";
import { useResource } from "@/shared/data/use-resource";
import { ROW_LINK } from "@/modules/dashboards/components/pieces";
import { LeaveStatusTag } from "@/modules/leave/components/leave-parts";
import { rangeLabel } from "@/modules/leave/lib/leave-view";
import { TabData } from "./profile-parts";

export function LeaveTab({ personId, first }: { personId: string; first: string }) {
  const leave = useResource(() => api.people.profileLeave(personId), [personId]);
  return (
    <TabData resource={leave} label="their leave">
      {(data) => (
        <div className="bb-split grid grid-cols-1 items-start gap-5 lg:grid-cols-3">
          <div className="flex min-w-0 flex-col gap-5 lg:col-span-2">
            <RequestPanel title="Upcoming" icon={CalendarCheck} requests={data.upcoming} empty={`${first} has no upcoming leave.`} />
            <RequestPanel title="Past" icon={History} requests={data.past} empty="No past leave." />
          </div>
          <Panel title="Balances" icon={CalendarCheck}>
            {data.balances.length === 0 ? (
              <EmptyState icon={CalendarCheck} title="No balances" headingLevel={4}>
                No leave types are set up for this year.
              </EmptyState>
            ) : (
              <ul className="m-0 flex list-none flex-col p-0" aria-label="Leave balances">
                {data.balances.map((b) => (
                  <li key={b.type.id} className={cx(ROW_LINK, "justify-between")}>
                    <span className="bb-row__title type-ui font-semibold">{b.type.name}</span>
                    <span className="bb-muted type-meta">{balanceText(b)}</span>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        </div>
      )}
    </TabData>
  );
}

function balanceText(b: LeaveBalance): string {
  const used = `${leaveDaysLabel(b.usedHalfDays)} used`;
  return b.leftHalfDays === null ? used : `${leaveDaysLabel(b.leftHalfDays)} left, ${used}`;
}

function RequestPanel({ title, icon: Icon, requests, empty }: { title: string; icon: typeof History; requests: LeaveRequest[]; empty: string }) {
  return (
    <Panel title={title} icon={Icon} meta={`${requests.length}`}>
      {requests.length === 0 ? (
        <EmptyState icon={Icon} title="No leave" headingLevel={4}>
          {empty}
        </EmptyState>
      ) : (
        <ul className="m-0 flex list-none flex-col p-0" aria-label={`${title} leave`}>
          {requests.map((r) => (
            <li key={r.id} className={cx(ROW_LINK, "flex-wrap")}>
              <span className="flex min-w-0 flex-1 basis-40 flex-col gap-0.5">
                <span className="bb-row__title type-ui font-semibold">{rangeLabel(r.startOn, r.endOn, r.part)}</span>
                <span className="bb-row__meta bb-muted type-meta">
                  {r.type.name}, {leaveDaysLabel(r.halfDays)}
                </span>
              </span>
              <LeaveStatusTag status={r.status} onPanel />
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}
