"use client";

import { CalendarCheck, Plus } from "lucide-react";
import type { LeaveMe } from "@big-brain/types";
import { Button, EmptyState } from "@big-brain/ui";
import { BalanceCards } from "./balance-cards";
import { select, type Loaded } from "./leave-parts";
import { RequestActionButtons } from "./request-actions";
import { RequestList } from "./request-list";
import type { LeaveActions } from "./use-leave-actions";

/** My leave: what is left of each type, then my requests with Withdraw and Cancel leave. */
export function MyLeavePanel({ me, onRetry, actions, onOpen, onAsk }: { me: Loaded<LeaveMe>; onRetry: () => void; actions: LeaveActions; onOpen: (id: string) => void; onAsk: () => void }) {
  const count = me.status === "ready" ? me.data.requests.length : 0;
  const pending = me.status === "ready" ? me.data.requests.filter((r) => r.status === "pending").length : 0;

  return (
    <div className="flex flex-col gap-5">
      <BalanceCards balances={select(me, (m) => m.balances)} onRetry={onRetry} year={me.status === "ready" ? me.data.year : undefined} />
      <RequestList
        requests={select(me, (m) => m.requests)}
        onRetry={onRetry}
        caption="My leave requests"
        errorTitle="Could not load your requests"
        onOpen={onOpen}
        meta={me.status === "ready" ? `${count} ${count === 1 ? "request" : "requests"} · ${pending} pending` : undefined}
        title="My requests"
        titleMeta={`${count} ${count === 1 ? "request" : "requests"} · ${pending} pending`}
        actions={(r) => <RequestActionButtons request={r} actions={actions} />}
        empty={
          <EmptyState
            icon={CalendarCheck}
            title="No leave requests yet"
            action={
              <Button icon={Plus} onClick={onAsk}>
                Ask for leave
              </Button>
            }
          >
            Ask for the days you need. A Superadmin approves it and you will be told.
          </EmptyState>
        }
      />
    </div>
  );
}
