"use client";

import { useState } from "react";
import { Banknote, Check, CircleCheck, CircleX, Ellipsis, ReceiptText } from "lucide-react";
import type { ExpenseRequest } from "@big-brain/types";
import { formatShortDate, formatTaka } from "@big-brain/shared";
import { Avatar, Button, EmptyState, Menu, Table, useToast, type TableColumn } from "@big-brain/ui";
import { api } from "@/shared/api/client";
import { PersonLink } from "@/shared/people/person-link";
import { useViewer } from "@/shared/session/viewer";
import { approvable, requestPermissions } from "@/modules/finance/lib/finance-view";
import { MarkPaidModal } from "@/modules/finance/components/mark-paid-modal";
import { ErrorBlock, requestMeta } from "@/modules/finance/components/request-cells";
import { plural } from "@/modules/finance/components/request-stats";
import { NoteModal } from "@/modules/leave/components/note-modal";
import type { Loaded } from "@/modules/leave/components/leave-parts";

export type QueueMode = "approve" | "pay";

export interface ExpenseQueueProps {
  /** "approve": pending requests (Approve, Decline, Approve and pay). "pay": approved requests (Mark paid). */
  mode: QueueMode;
  requests: Loaded<ExpenseRequest[]>;
  onRetry: () => void;
  /** Opens the request with its receipt and history. */
  onOpen: (id: string) => void;
  /** After any decision or payment, so the page and the nav count load again. */
  onChanged: () => void;
}

const sum = (rows: readonly ExpenseRequest[]) => rows.reduce((n, r) => n + r.amountPoisha, 0);

/**
 * One work queue of expense requests with the decision on each row, so a Superadmin
 * does not have to open every request. The full request still opens from the row.
 */
export function ExpenseQueue({ mode, requests, onRetry, onOpen, onChanged }: ExpenseQueueProps) {
  const { viewer } = useViewer();
  const { toast } = useToast();
  const [busyId, setBusyId] = useState<string | null>(null);
  const [bulkBusy, setBulkBusy] = useState(false);
  const [declining, setDeclining] = useState<ExpenseRequest | null>(null);
  const [paying, setPaying] = useState<ExpenseRequest | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const rows = requests.status === "ready" ? requests.data : [];
  const approve = mode === "approve";

  const approveOne = async (r: ExpenseRequest) => {
    setBusyId(r.id);
    try {
      await api.finance.approveRequest(r.id);
      toast({ tone: "success", icon: CircleCheck, title: `${r.reference} approved`, description: `${r.requester.name}, ${formatTaka(r.amountPoisha)}. It is now waiting to be paid.` });
      onChanged();
    } catch (error) {
      toast({ tone: "danger", title: "Not approved", description: error instanceof Error ? error.message : "Try again in a moment." });
    } finally {
      setBusyId(null);
    }
  };

  const approveMany = async (chosen: readonly ExpenseRequest[], clear?: () => void) => {
    const { ok, skipped } = approvable(chosen, viewer);
    if (ok.length === 0) return;
    setBulkBusy(true);
    const failed: string[] = [];
    for (const r of ok) {
      try {
        await api.finance.approveRequest(r.id);
      } catch {
        failed.push(r.reference);
      }
    }
    setBulkBusy(false);
    clear?.();
    setSelected(new Set());
    onChanged();
    const done = ok.length - failed.length;
    toast({
      tone: failed.length ? "attention" : "success",
      icon: CircleCheck,
      title: `Approved ${plural(done, "request")}`,
      description:
        [skipped.length ? `${plural(skipped.length, "request")} left for another Superadmin (your own).` : "", failed.length ? `Could not approve ${failed.join(", ")}. Try them again.` : ""]
          .filter(Boolean)
          .join(" ") || "They are now waiting to be paid.",
    });
  };

  const columns: TableColumn<ExpenseRequest>[] = [
    {
      id: "who",
      header: "Requested by",
      sortValue: (r) => r.requester.name,
      cell: (r) => (
        <span className="inline-flex min-w-0 items-center gap-2.5">
          <Avatar name={r.requester.name} color={r.requester.role.color} src={r.requester.avatarUrl} size="sm" />
          <span className="flex min-w-0 flex-col">
            <PersonLink person={r.requester} colored className="truncate" />
            <span className="bb-muted type-meta whitespace-nowrap">
              <span className="bb-mono">{r.reference}</span> · {formatShortDate(r.submittedAt)}
            </span>
          </span>
        </span>
      ),
    },
    {
      id: "purpose",
      header: "Purpose",
      sortValue: (r) => r.purpose.toLowerCase(),
      cell: (r) => (
        <span className="flex min-w-[12rem] flex-col">
          <span className="text-text">{r.purpose}</span>
          <span className="bb-muted type-meta">
            {requestMeta(r)} · {r.entityId === "lab" ? "Lab" : "Company"}
          </span>
        </span>
      ),
    },
    { id: "amount", header: "Amount", numeric: true, sortValue: (r) => r.amountPoisha, cell: (r) => <span className="whitespace-nowrap font-medium text-text">{formatTaka(r.amountPoisha)}</span> },
    {
      id: "actions",
      header: "Actions",
      hideHeader: true,
      cell: (r) => {
        const can = requestPermissions(r, viewer);
        const busy = busyId === r.id || bulkBusy;
        if (!approve) {
          return (
            <span className="flex justify-end">
              <Button size="sm" icon={Banknote} disabled={busy} aria-label={`Mark ${r.reference} paid`} onClick={() => setPaying(r)}>
                Mark paid...
              </Button>
            </span>
          );
        }
        const more = [
          ...(can.canReject ? [{ id: "decline", label: "Decline...", icon: CircleX, onSelect: () => setDeclining(r) }] : []),
          ...(can.canPayNow ? [{ id: "pay", label: "Approve and pay...", icon: Banknote, onSelect: () => setPaying(r) }] : []),
        ];
        return (
          <>
            {/* Phones: Approve and a More menu share one row, instead of three buttons wrapping to two. */}
            <span className="flex items-center justify-end gap-2 sm:hidden">
              {can.canApprove ? (
                <Button size="sm" icon={CircleCheck} disabled={busy} aria-label={`Approve ${r.reference} from ${r.requester.name}`} onClick={() => void approveOne(r)}>
                  Approve
                </Button>
              ) : (
                <span className="bb-muted type-meta text-right">Your own request: another Superadmin approves it</span>
              )}
              {more.length > 0 ? (
                <Menu
                  label={`More actions for ${r.reference}`}
                  align="end"
                  items={more}
                  trigger={
                    <Button size="sm" variant="secondary" icon={Ellipsis} disabled={busy} aria-label={`More actions for ${r.reference}`}>
                      More
                    </Button>
                  }
                />
              ) : null}
            </span>
          <span className="hidden flex-wrap items-center justify-end gap-2 sm:flex">
            {can.canApprove ? (
              <Button size="sm" icon={CircleCheck} disabled={busy} aria-label={`Approve ${r.reference} from ${r.requester.name}`} onClick={() => void approveOne(r)}>
                Approve
              </Button>
            ) : (
              <span className="bb-muted type-meta max-w-[12rem] text-right">Your own request: another Superadmin approves it</span>
            )}
            {can.canReject ? (
              <Button size="sm" variant="secondary" icon={CircleX} disabled={busy} aria-label={`Decline ${r.reference} from ${r.requester.name}`} onClick={() => setDeclining(r)}>
                Decline...
              </Button>
            ) : null}
            {can.canPayNow ? (
              <Button size="sm" variant="secondary" icon={Banknote} disabled={busy} aria-label={`Approve and pay ${r.reference}`} onClick={() => setPaying(r)}>
                Approve and pay...
              </Button>
            ) : null}
          </span>
          </>
        );
      },
    },
  ];

  const canBulk = approve ? approvable(rows, viewer).ok.length : 0;
  const title = approve ? "Expense requests to approve" : "Approved expenses to pay";
  const meta = requests.status === "ready" ? `${plural(rows.length, "request")} · ${formatTaka(sum(rows))}` : undefined;

  return (
    <>
      <Table
        caption={approve ? "Expense requests to approve" : "Approved expense requests to pay"}
        title={title}
        titleMeta={meta}
        meta={meta}
        titleActions={
          approve && canBulk > 1 ? (
            <Button size="sm" icon={Check} busy={bulkBusy} busyLabel="Approving..." onClick={() => void approveMany(rows)}>
              Approve all {canBulk}
            </Button>
          ) : undefined
        }
        columns={columns}
        rows={rows}
        getRowId={(r) => r.id}
        getRowLabel={(r) => `${r.reference}, ${r.requester.name}`}
        onRowClick={(r) => onOpen(r.id)}
        selectable={approve}
        selectedIds={selected}
        onSelectionChange={setSelected}
        bulkActions={(chosen, clear) => {
          const count = approvable(chosen, viewer).ok.length;
          return (
            <Button size="sm" icon={Check} onClick={() => void approveMany(chosen, clear)} disabled={count === 0} busy={bulkBusy} busyLabel="Approving...">
              {count === 0 ? "None you can approve" : `Approve ${count}`}
            </Button>
          );
        }}
        status={requests.status === "loading" ? "loading" : requests.status === "error" ? "error" : "ready"}
        error={requests.status === "error" ? <ErrorBlock message={requests.error.message} onRetry={onRetry} /> : undefined}
        empty={
          approve ? (
            <EmptyState icon={CircleCheck} tone="success" title="Nothing to approve">
              New expense requests from the team show here, and you get a notification.
            </EmptyState>
          ) : (
            <EmptyState icon={ReceiptText} tone="success" title="Nothing to pay">
              Requests you approve wait here until you mark them paid from a fund.
            </EmptyState>
          )
        }
      />
      <NoteModal
        open={declining !== null}
        onClose={() => setDeclining(null)}
        icon={CircleX}
        title={declining ? `Decline ${declining.requester.name}'s request?` : "Decline request?"}
        noteLabel="Reason"
        noteHint="They see this note with the decision."
        required
        confirmLabel="Decline request"
        busyLabel="Declining..."
        confirmIcon={CircleX}
        onConfirm={async (note) => {
          const r = declining;
          if (!r) return;
          await api.finance.rejectRequest(r.id, note);
          setDeclining(null);
          toast({ tone: "attention", icon: CircleX, title: `${r.reference} declined`, description: r.requester.name });
          onChanged();
        }}
      >
        {declining ? `${declining.reference}, ${declining.purpose}, ${formatTaka(declining.amountPoisha)}. Nothing is deleted; it stays in History as rejected.` : null}
      </NoteModal>
      <MarkPaidModal
        request={paying}
        onClose={() => setPaying(null)}
        onPaid={(updated, approvedToo) => {
          setPaying(null);
          toast({
            tone: "success",
            icon: Banknote,
            title: approvedToo ? `${updated.reference} approved and paid` : `${updated.reference} paid`,
            description: updated.paidFrom ? `Recorded in ${updated.paidFrom.fundName}, ${updated.paidFrom.budgetHeadName}.` : undefined,
          });
          onChanged();
        }}
      />
    </>
  );
}
