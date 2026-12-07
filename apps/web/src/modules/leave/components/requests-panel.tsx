"use client";

import { CalendarCheck, CircleCheck, Pencil } from "lucide-react";
import type { LeaveRequest } from "@big-brain/types";
import { Button, EmptyState } from "@big-brain/ui";
import { select, type Loaded } from "./leave-parts";
import { RequestActionButtons } from "./request-actions";
import { RequestList } from "./request-list";
import type { LeaveActions } from "./use-leave-actions";

/** Superadmin: requests waiting for a decision first (Approve, Decline), then everything decided. */
export function RequestsPanel({ all, onRetry, actions, onOpen, onRecord }: { all: Loaded<LeaveRequest[]>; onRetry: () => void; actions: LeaveActions; onOpen: (id: string) => void; onRecord: () => void }) {
  const pending = select(all, (rows) => rows.filter((r) => r.status === "pending"));
  const decided = select(all, (rows) => rows.filter((r) => r.status !== "pending"));
  const pendingCount = pending.status === "ready" ? pending.data.length : 0;
  const decidedCount = decided.status === "ready" ? decided.data.length : 0;

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-3">
        {/* FUI keeps its heading row. Standard puts the title, the count and Record leave in the table card's head. */}
        <div className="flex flex-wrap items-center justify-between gap-3 standard:hidden">
          <h2 className="type-section m-0 text-text fui:uppercase">Waiting for a decision</h2>
          <Button variant="secondary" icon={Pencil} onClick={onRecord}>
            Record leave
          </Button>
        </div>
        <RequestList
          requests={pending}
          onRetry={onRetry}
          caption="Leave requests waiting for a decision"
          errorTitle="Could not load requests"
          showPerson
          onOpen={onOpen}
          meta={pending.status === "ready" ? `${pendingCount} waiting` : undefined}
          title="Waiting for a decision"
          titleMeta={`${pendingCount} waiting`}
          titleActions={
            <Button size="sm" variant="secondary" icon={Pencil} onClick={onRecord}>
              Record leave
            </Button>
          }
          actions={(r) => <RequestActionButtons request={r} actions={actions} decide />}
          empty={
            <EmptyState icon={CircleCheck} tone="success" title="Nothing is waiting">
              New requests show here, soonest start first. You will also get a notification.
            </EmptyState>
          }
        />
      </div>
      <div className="flex flex-col gap-3">
        <h2 className="type-section m-0 text-text standard:hidden fui:uppercase">Decided</h2>
        <RequestList
          requests={decided}
          onRetry={onRetry}
          caption="Decided leave requests"
          errorTitle="Could not load requests"
          showPerson
          onOpen={onOpen}
          meta={decided.status === "ready" ? `${decidedCount} ${decidedCount === 1 ? "request" : "requests"}` : undefined}
          title="Decided"
          titleMeta={`${decidedCount} ${decidedCount === 1 ? "request" : "requests"}`}
          actions={(r) => <RequestActionButtons request={r} actions={actions} />}
          empty={
            <EmptyState icon={CalendarCheck} title="No decided requests yet">
              Approved, declined, withdrawn and cancelled requests show here.
            </EmptyState>
          }
        />
      </div>
    </div>
  );
}
