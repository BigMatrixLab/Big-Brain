"use client";

import { useState } from "react";
import { CircleCheck, CircleX, ReceiptText } from "lucide-react";
import type { ApprovalItem, HomeApprovals } from "@big-brain/types";
import { dhakaDayKey, formatTaka } from "@big-brain/shared";
import { EmptyState, Panel, useToast } from "@big-brain/ui";
import { api } from "@/shared/api/client";
import { routes } from "@/shared/nav/routes";
import { useViewer } from "@/shared/session/viewer";
import { ViewAllLink } from "@/modules/dashboards/components/pieces";
import { plural } from "@/modules/dashboards/lib/dashboard-format";
import { NoteModal } from "@/modules/leave/components/note-modal";
import { leaveMeta, withoutItem, type ExpenseItem, type LeaveItem } from "../lib/approval-format";
import { ExpenseRow, FundRow, LeaveRow } from "./approval-rows";

type Decidable = ExpenseItem | LeaveItem;

const failure = (error: unknown) => (error instanceof Error ? error.message : "Try again in a moment.");
const keyOf = (item: ApprovalItem) => `${item.kind}:${item.id}`;

function declineTitle(item: Decidable | null): string {
  if (!item) return "Decline request?";
  return item.kind === "expense" ? `Decline ${item.reference}?` : `Decline ${item.requester.name}'s leave?`;
}

function declineNote(item: Decidable | null): string | null {
  if (!item) return null;
  if (item.kind === "expense") return `${item.purpose}, ${formatTaka(item.amountPoisha)}. Nothing is deleted; the request stays in the list as rejected.`;
  return `${leaveMeta(item)}. Nothing is deleted; the request stays in the list as declined.`;
}

/**
 * Home's one approvals inbox: expense requests, leave requests and funding calls closing soon, oldest first.
 * Approve acts at once; Decline asks for a reason. A decided row leaves the list at once and comes back if it fails.
 * Neither action has an Undo in its own module, so the toast has none either.
 */
export function ApprovalsPanel({ approvals: initial, now }: { approvals: HomeApprovals; now: number }) {
  const { viewer } = useViewer();
  const { toast } = useToast();
  const [approvals, setApprovals] = useState(initial);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [declining, setDeclining] = useState<Decidable | null>(null);
  const today = dhakaDayKey(now);

  const approve = async (item: Decidable) => {
    const before = approvals;
    setBusyKey(keyOf(item));
    setApprovals((a) => withoutItem(a, item));
    try {
      if (item.kind === "expense") {
        await api.finance.approveRequest(item.id);
        toast({ tone: "success", icon: CircleCheck, title: `${item.reference} approved`, description: `${item.requester.name}, ${formatTaka(item.amountPoisha)}` });
      } else {
        await api.leave.approve(item.id);
        toast({ tone: "success", icon: CircleCheck, title: "Leave approved", description: `${item.requester.name}, ${leaveMeta(item)}` });
      }
    } catch (error) {
      setApprovals(before);
      toast({ tone: "danger", title: "That did not work", description: failure(error) });
    } finally {
      setBusyKey(null);
    }
  };

  const decline = async (item: Decidable, note: string) => {
    if (item.kind === "expense") await api.finance.rejectRequest(item.id, note);
    else await api.leave.decline(item.id, { note });
    setDeclining(null);
    setApprovals((a) => withoutItem(a, item));
    toast({ tone: "attention", icon: CircleX, title: item.kind === "expense" ? `${item.reference} declined` : "Leave declined", description: item.requester.name });
  };

  const rows = approvals.items.map((item) => {
    const busy = busyKey === keyOf(item);
    if (item.kind === "expense") {
      return <ExpenseRow key={keyOf(item)} item={item} own={item.requester.id === viewer.id} busy={busy} onApprove={() => void approve(item)} onDecline={() => setDeclining(item)} />;
    }
    if (item.kind === "leave") {
      return <LeaveRow key={keyOf(item)} item={item} busy={busy} onApprove={() => void approve(item)} onDecline={() => setDeclining(item)} />;
    }
    return <FundRow key={keyOf(item)} item={item} today={today} />;
  });

  return (
    <Panel
      title="Approvals"
      className="bb-home__approvals"
      headingLevel={2}
      icon={ReceiptText}
      iconTone="attention"
      meta={approvals.count > 0 ? `${approvals.count} waiting` : undefined}
      actions={viewer.level === "superadmin" ? <ViewAllLink href={routes.expenseRequests} label="View all expense requests" /> : undefined}
      bodyClassName="standard:px-1.5 standard:py-1.5"
    >
      {approvals.count === 0 ? (
        <EmptyState icon={CircleCheck} tone="success" title="No requests waiting">
          New expense requests show up here for you to approve.
        </EmptyState>
      ) : (
        <div className="flex flex-col gap-1">
          <ul className="m-0 flex list-none flex-col p-0" aria-label="Approvals waiting">
            {rows}
          </ul>
          {approvals.expenseCount > 0 ? (
            <p className="bb-rowtotal bb-muted m-0 flex flex-wrap justify-between gap-2 standard:type-meta standard:px-3 standard:pt-1 standard:pb-2">
              <span>{plural(approvals.expenseCount, "expense request")} in all</span>
              <span className="bb-mono tabular-nums">{formatTaka(approvals.totalPoisha)}</span>
            </p>
          ) : null}
        </div>
      )}
      <NoteModal
        open={declining !== null}
        onClose={() => setDeclining(null)}
        icon={CircleX}
        title={declineTitle(declining)}
        noteLabel="Reason"
        noteHint="They see this note with the decision."
        required
        confirmLabel="Decline request"
        busyLabel="Declining..."
        confirmIcon={CircleX}
        onConfirm={async (note) => {
          if (declining) await decline(declining, note);
        }}
      >
        {declineNote(declining)}
      </NoteModal>
    </Panel>
  );
}
