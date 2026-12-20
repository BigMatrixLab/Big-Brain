"use client";

import { useState } from "react";
import { CircleCheck, FileCheck2, Stamp, X } from "lucide-react";
import type { DocumentRequest } from "@big-brain/types";
import { formatDate, formatDateTime, formatRelative } from "@big-brain/shared";
import { Button, EmptyState, Table, type TableColumn } from "@big-brain/ui";
import { DeclineRequestDialog, RequestStatusTag } from "@/modules/documents/components/document-requests";
import { LeaveError, PersonLine, type Loaded } from "@/modules/leave/components/leave-parts";
import { useViewer } from "@/shared/session/viewer";

export type DocumentQueueMode = "pending" | "decided";

export interface DocumentQueueProps {
  mode: DocumentQueueMode;
  requests: Loaded<DocumentRequest[]>;
  onRetry: () => void;
  /** Issue: opens the issue sheet with the request filled in. */
  onIssue: (request: DocumentRequest) => void;
  /** After a decline, so the page loads again and the nav count follows. */
  onChanged: () => void;
}

/**
 * Document requests: letters and certificates people asked for. Waiting ones can be issued (the issue sheet opens
 * with the type, person and purpose filled in) or declined with a reason; decided ones are the history.
 * A request of your own is issued by someone else.
 */
export function DocumentQueue({ mode, requests, onRetry, onIssue, onChanged }: DocumentQueueProps) {
  const { viewer } = useViewer();
  const [declining, setDeclining] = useState<DocumentRequest | null>(null);
  const waiting = mode === "pending";
  const rows = requests.status === "ready" ? requests.data : [];
  const count = rows.length;

  const columns: TableColumn<DocumentRequest>[] = [
    { id: "person", header: "Person", sortValue: (r) => r.person.name.toLowerCase(), cell: (r) => <PersonLine person={r.person} /> },
    {
      id: "document",
      header: "Document",
      sortValue: (r) => r.typeName.toLowerCase(),
      cell: (r) => (
        <span className="flex min-w-[12rem] flex-col">
          <span className="text-text">{r.typeName}</span>
          <span className="bb-muted type-meta">
            {r.purpose}
            {r.note ? ` · ${r.note}` : ""}
          </span>
        </span>
      ),
    },
    {
      id: "asked",
      header: "Asked",
      sortValue: (r) => r.requestedAt,
      firstSortDirection: waiting ? "ascending" : "descending",
      cell: (r) => (
        <time dateTime={r.requestedAt} title={formatDateTime(r.requestedAt)} className="whitespace-nowrap">
          {waiting ? formatRelative(r.requestedAt) : formatDate(r.requestedAt)}
        </time>
      ),
    },
    waiting
      ? {
          id: "actions",
          header: "Actions",
          hideHeader: true,
          cell: (r) =>
            r.person.id === viewer.id ? (
              <span className="bb-muted type-meta flex justify-end whitespace-nowrap">Another Admin issues it</span>
            ) : (
              <span className="flex flex-wrap justify-end gap-2">
                <Button size="sm" variant="solid" icon={Stamp} aria-label={`Issue ${r.typeName} for ${r.person.name}`} onClick={() => onIssue(r)}>
                  Issue
                </Button>
                <Button size="sm" variant="secondary" icon={X} aria-label={`Decline ${r.typeName} for ${r.person.name}`} onClick={() => setDeclining(r)}>
                  Decline
                </Button>
              </span>
            ),
        }
      : {
          id: "status",
          header: "Outcome",
          sortValue: (r) => r.status,
          cell: (r) => (
            <span className="flex flex-col gap-0.5">
              <RequestStatusTag status={r.status} />
              {r.status === "declined" && r.declineReason ? <span className="type-meta text-danger">{r.declineReason}</span> : null}
              {r.decidedAt && r.status !== "withdrawn" ? (
                <span className="bb-muted type-meta">
                  {formatDate(r.decidedAt)}
                  {r.decidedBy ? ` by ${r.decidedBy.name}` : ""}
                  {r.referenceNumber ? ` · ${r.referenceNumber}` : ""}
                </span>
              ) : null}
            </span>
          ),
        },
  ];

  if (requests.status === "error") return <LeaveError title="Could not load document requests" message={requests.error.message} onRetry={onRetry} />;

  return (
    <>
      <Table
        caption={waiting ? "Document requests waiting for a decision" : "Decided document requests"}
        title={waiting ? "Document requests to decide" : "Decided document requests"}
        titleMeta={requests.status === "ready" ? `${count} ${count === 1 ? "request" : "requests"}${waiting ? " waiting" : ""}` : undefined}
        meta={requests.status === "ready" ? `${count} ${count === 1 ? "request" : "requests"}${waiting ? " waiting · oldest first" : ""}` : undefined}
        columns={columns}
        rows={rows}
        getRowId={(r) => r.id}
        defaultSort={{ columnId: "asked", direction: waiting ? "ascending" : "descending" }}
        status={requests.status === "loading" ? "loading" : "ready"}
        empty={
          waiting ? (
            <EmptyState icon={CircleCheck} tone="success" title="No document requests waiting">
              When someone asks for a letter or certificate, it shows here, oldest first. You also get a notification.
            </EmptyState>
          ) : (
            <EmptyState icon={FileCheck2} title="No decided document requests yet">
              Issued, declined and withdrawn requests show here.
            </EmptyState>
          )
        }
      />
      {declining ? (
        <DeclineRequestDialog
          request={declining}
          onClose={() => setDeclining(null)}
          onDeclined={() => {
            setDeclining(null);
            onChanged();
          }}
        />
      ) : null}
    </>
  );
}
