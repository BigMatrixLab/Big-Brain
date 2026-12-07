"use client";

import { Plus, ReceiptText } from "lucide-react";
import type { ExpenseRequest } from "@big-brain/types";
import { formatDayKey, formatTaka } from "@big-brain/shared";
import { Button, EmptyState, ExpenseRequest as ExpenseRequestCard, Table, type TableColumn } from "@big-brain/ui";
import type { ResourceResult } from "@/shared/data/use-resource";
import { routes } from "@/shared/nav/routes";
import { ErrorBlock, requestMeta, StatusCell } from "./request-cells";
import { toRequestData } from "./request-data";
import { MyRequestStats, plural, useFui } from "./request-stats";

/** The signed-in person's requests: cards on phones, a table from small screens up. */
export function MyRequestsPanel({
  mine,
  onOpen,
  onNew,
}: {
  mine: ResourceResult<ExpenseRequest[]>;
  onOpen: (id: string) => void;
  onNew: () => void;
}) {
  const fui = useFui();
  const columns: TableColumn<ExpenseRequest>[] = [
    { id: "ref", header: "Request", sortValue: (r) => r.reference, cell: (r) => <span className="bb-mono whitespace-nowrap">{r.reference}</span> },
    {
      id: "purpose",
      header: "Purpose",
      sortValue: (r) => r.purpose.toLowerCase(),
      cell: (r) => (
        <span className="flex min-w-[12rem] flex-col">
          <span className="text-text">{r.purpose}</span>
          <span className="bb-muted type-meta">{requestMeta(r)}</span>
          {r.status === "rejected" && r.rejectionReason ? <span className="type-meta text-danger">{r.rejectionReason}</span> : null}
        </span>
      ),
    },
    { id: "spent", header: "Spent on", sortValue: (r) => r.expenseDate, cell: (r) => <span className="whitespace-nowrap">{formatDayKey(r.expenseDate)}</span> },
    { id: "amount", header: "Amount", numeric: true, sortValue: (r) => r.amountPoisha, cell: (r) => formatTaka(r.amountPoisha) },
    { id: "status", header: "Status", sortValue: (r) => r.status, cell: (r) => <StatusCell r={r} /> },
  ];

  const pending = mine.status === "ready" ? mine.data.filter((r) => r.status === "pending").length : 0;

  return (
    <section aria-label="My requests" className="flex flex-col gap-3 fui:gap-4">
      {fui && mine.status !== "error" ? <MyRequestStats rows={mine.status === "ready" ? mine.data : null} /> : null}
      {mine.status === "ready" && mine.data.length > 0 ? (
        // Phones: one card per request, so amount and status are visible without scrolling sideways.
        <ul
          className="m-0 flex list-none flex-col gap-3 p-0 sm:hidden"
          aria-label="My expense requests"
          onClickCapture={(event) => {
            const target = event.target as Element;
            const item = target.closest<HTMLElement>("li[data-request-id]");
            if (!target.closest("a") || !item?.dataset.requestId) return;
            event.preventDefault();
            onOpen(item.dataset.requestId);
          }}
        >
          {mine.data.map((r) => (
            <li key={r.id} data-request-id={r.id}>
              <ExpenseRequestCard request={toRequestData(r)} variant="card" href={routes.expenseRequest(r.id)} />
            </li>
          ))}
        </ul>
      ) : null}
      <Table
        className={mine.status === "ready" && mine.data.length > 0 ? "max-sm:hidden" : undefined}
        caption="My expense requests"
        title="My requests"
        titleMeta={mine.status === "ready" ? `${plural(mine.data.length, "request")} · ${pending} pending` : undefined}
        columns={columns}
        rows={mine.status === "ready" ? mine.data : []}
        meta={mine.status === "ready" ? `${plural(mine.data.length, "request")} · ${pending} pending` : undefined}
        getRowId={(r) => r.id}
        onRowClick={(r) => onOpen(r.id)}
        status={mine.status === "loading" ? "loading" : mine.status === "error" ? "error" : "ready"}
        error={mine.status === "error" ? <ErrorBlock message={mine.error.message} onRetry={mine.reload} /> : undefined}
        empty={
          <EmptyState
            icon={ReceiptText}
            title="No expense requests yet"
            action={
              <Button icon={Plus} onClick={onNew}>
                New request
              </Button>
            }
          >
            Need money for data collection, transport or equipment? Send a request with the receipt.
          </EmptyState>
        }
      />
    </section>
  );
}
