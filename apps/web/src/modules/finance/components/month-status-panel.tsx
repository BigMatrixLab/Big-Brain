"use client";

import { useEffect, useState } from "react";
import { CalendarCheck, CircleDashed, Lock, LockOpen } from "lucide-react";
import type { FinanceMonth } from "@big-brain/types";
import { formatDate, formatTaka } from "@big-brain/shared";
import { Alert, Button, Modal, StatusTag, Table, TextArea, useToast, type TableColumn } from "@big-brain/ui";
import { api } from "@/shared/api/client";
import { useAction } from "@/shared/data/use-resource";
import { monthLabel, monthOnly } from "../lib/finance-view";

export interface MonthStatusPanelProps {
  months: FinanceMonth[];
  /** Called after a month is closed or reopened, to reload the page's numbers. */
  onChanged: () => void;
}

function MonthTag({ month }: { month: FinanceMonth }) {
  if (month.status === "closed") {
    return (
      <StatusTag tone="neutral" icon={Lock} onPanel>
        Closed
      </StatusTag>
    );
  }
  if (month.current) {
    return (
      <StatusTag tone="neutral" icon={CircleDashed} onPanel>
        In progress
      </StatusTag>
    );
  }
  return (
    <StatusTag tone="amber" icon={LockOpen} onPanel>
      {month.reopenedAt ? "Reopened" : "Open"}
    </StatusTag>
  );
}

/** The last six months with their status, "Close October" for the next month to close, and reopen with a reason. */
export function MonthStatusPanel({ months, onChanged }: MonthStatusPanelProps) {
  const { toast } = useToast();
  // Links to "#months" (a fund card's "Reopen a month") arrive before this panel loads, so jump here once it is shown.
  useEffect(() => {
    if (window.location.hash !== "#months") return;
    document.getElementById("months")?.scrollIntoView({ block: "start" });
  }, []);
  const [closing, setClosing] = useState<FinanceMonth | null>(null);
  const [reopening, setReopening] = useState<FinanceMonth | null>(null);
  const [reason, setReason] = useState("");
  const [reasonError, setReasonError] = useState<string | undefined>();
  const [close, closeState] = useAction((month: string) => api.finance.closeMonth(month));
  const [reopen, reopenState] = useAction((month: string, why: string) => api.finance.reopenMonth(month, why));

  const ordered = [...months].sort((a, b) => b.month.localeCompare(a.month));
  const nextToClose = [...months].sort((a, b) => a.month.localeCompare(b.month)).find((m) => m.status === "open" && !m.current);

  const confirmClose = async () => {
    if (!closing) return;
    const done = await close(closing.month);
    if (!done) return;
    setClosing(null);
    toast({ tone: "success", icon: CalendarCheck, title: `${monthLabel(done.month)} closed`, description: "Its numbers are now read-only." });
    onChanged();
  };

  const reasonMessage = (value: string) => (value.trim() ? undefined : "Write why the month must change. It is kept in the audit log.");

  const confirmReopen = async () => {
    if (!reopening) return;
    const message = reasonMessage(reason);
    setReasonError(message);
    if (message) return;
    const done = await reopen(reopening.month, reason.trim());
    if (!done) return;
    setReopening(null);
    toast({ tone: "info", icon: LockOpen, title: `${monthLabel(done.month)} reopened`, description: "Close it again once the fix is in." });
    onChanged();
  };

  const openCount = months.filter((m) => m.status === "open" && !m.current).length;
  const startReopen = (m: FinanceMonth) => {
    setReason("");
    setReasonError(undefined);
    reopenState.reset();
    setReopening(m);
  };

  // A table card like the Dashboard's Overdue cards: sortable columns, the action in the last cell.
  const columns: TableColumn<FinanceMonth>[] = [
    {
      id: "month",
      header: "Month",
      sortValue: (m) => m.month,
      cell: (m) => (
        <span className="flex min-w-0 flex-col">
          <span className="font-semibold">{monthLabel(m.month)}</span>
          <span className="bb-muted type-meta">
            {m.status === "closed" && m.closedAt
              ? (
                <>
                  Closed {formatDate(m.closedAt)}
                  {m.closedBy ? <span className="max-sm:hidden"> by {m.closedBy.name}</span> : null}
                </>
              )
              : m.reopenedAt && m.reopenReason
                ? `Reopened: ${m.reopenReason}`
                : m.current
                  ? "This month"
                  : "Ended, not closed yet"}
          </span>
        </span>
      ),
    },
    { id: "income", header: "Income", numeric: true, sortValue: (m) => m.incomePoisha, cell: (m) => formatTaka(m.incomePoisha) },
    { id: "spent", header: "Spent", numeric: true, sortValue: (m) => m.expensePoisha, cell: (m) => formatTaka(m.expensePoisha) },
    { id: "status", header: "Status", sortValue: (m) => (m.current ? 0 : m.status === "open" ? 1 : 2), cell: (m) => <MonthTag month={m} /> },
    {
      id: "action",
      header: "Action",
      align: "end",
      cell: (m) =>
        nextToClose?.month === m.month ? (
          <Button variant="secondary" size="sm" icon={CalendarCheck} onClick={() => setClosing(m)}>
            Close {monthOnly(m.month)}
          </Button>
        ) : m.status === "closed" ? (
          <Button variant="ghost" size="sm" icon={LockOpen} onClick={() => startReopen(m)} aria-label={`Reopen ${monthLabel(m.month)}`}>
            Reopen
          </Button>
        ) : null,
    },
  ];

  return (
    <section id="months" aria-label="Month-end closing" className="flex min-w-0 scroll-mt-20 flex-col gap-3">
      <Table
        caption="Month-end closing, newest month first"
        title="Month-end closing"
        titleMeta={`${months.length} months · ${openCount === 0 ? "all closed" : `${openCount} to close`}`}
        columns={columns}
        rows={ordered}
        getRowId={(m) => m.month}
        defaultSort={{ columnId: "month", direction: "descending" }}
        meta={`${months.length} months · ${openCount === 0 ? "all closed" : `${openCount} to close`} · closed months cannot change`}
      />      <Modal
        open={closing !== null}
        onClose={() => {
          setClosing(null);
          closeState.reset();
        }}
        role="alertdialog"
        icon={CalendarCheck}
        title={closing ? `Close ${monthLabel(closing.month)}?` : ""}
        footer={
          <>
            <Button variant="secondary" onClick={() => setClosing(null)}>
              Cancel
            </Button>
            <Button variant="danger" icon={CalendarCheck} onClick={confirmClose} busy={closeState.busy} busyLabel="Closing...">
              {closing ? `Close ${monthOnly(closing.month)}` : "Close month"}
            </Button>
          </>
        }
      >
        <p className="m-0">
          Income and expenses dated in {closing ? monthLabel(closing.month) : "this month"} become read-only in every fund. Totals and history are kept.
        </p>
        <p className="m-0 mt-2">This cannot be undone here. A Superadmin can reopen it later only by giving a reason, which goes in the audit log.</p>
        {closeState.error ? (
          <Alert tone="danger" title="The month is still open" className="mt-3">
            {closeState.error.message}
          </Alert>
        ) : null}
      </Modal>

      <Modal
        open={reopening !== null}
        onClose={() => setReopening(null)}
        icon={LockOpen}
        iconTone="attention"
        title={reopening ? `Reopen ${monthLabel(reopening.month)}?` : ""}
        footer={
          <>
            <Button variant="secondary" onClick={() => setReopening(null)}>
              Cancel
            </Button>
            <Button icon={LockOpen} onClick={confirmReopen} busy={reopenState.busy} busyLabel="Reopening...">
              {reopening ? `Reopen ${monthOnly(reopening.month)}` : "Reopen month"}
            </Button>
          </>
        }
      >
        <div className="flex flex-col gap-3">
          <p className="m-0">Its numbers can change again until you close it. Everyone with Finance access sees the reason.</p>
          <TextArea
            label="Reason for reopening"
            hint="For example: Void a duplicated travel bill."
            value={reason}
            onValueChange={(v) => {
              setReason(v);
              if (reasonError) setReasonError(reasonMessage(v));
            }}
            onBlur={() => setReasonError(reasonMessage(reason))}
            error={reasonError}
            maxRows={4}
            data-autofocus
          />
          {reopenState.error ? (
            <Alert tone="danger" title="The month is still closed">
              {reopenState.error.message}
            </Alert>
          ) : null}
        </div>
      </Modal>
    </section>
  );
}
