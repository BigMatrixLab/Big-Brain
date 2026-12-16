"use client";

import type { ReactNode } from "react";
import type { LeaveRequest } from "@big-brain/types";
import { leaveDaysLabel } from "@big-brain/shared";
import { Table, type TableColumn } from "@big-brain/ui";
import { rangeLabel } from "../lib/leave-view";
import { LeaveError, LeaveStatusTag, PersonLine, type Loaded } from "./leave-parts";
import { PersonLink } from "@/shared/people/person-link";

export interface RequestListProps {
  requests: Loaded<LeaveRequest[]>;
  onRetry: () => void;
  caption: string;
  /** Show who asked (the Requests tab). */
  showPerson?: boolean;
  onOpen: (id: string) => void;
  /** Buttons for one row (Approve, Decline, Withdraw...). Shown in the row on desktop and in the card on phones. */
  actions?: (r: LeaveRequest) => ReactNode;
  empty: ReactNode;
  errorTitle: string;
  meta?: string;
  /** Standard: the card's head, as on the Dashboard's tables (FUI names the card with `caption` and `meta`). */
  title?: string;
  titleMeta?: string;
  /** Standard: a button at the head's right end, for example Record leave. */
  titleActions?: ReactNode;
}

function Dates({ r }: { r: LeaveRequest }) {
  return (
    <span className="flex min-w-[10rem] flex-col">
      <span className="text-text">{rangeLabel(r.startOn, r.endOn, r.part)}</span>
      {r.status === "declined" && r.decisionNote ? <span className="type-meta text-danger">{r.decisionNote}</span> : null}
      {r.status === "cancelled" && r.decisionNote ? <span className="bb-muted type-meta">{r.decisionNote}</span> : null}
      {r.recordedBy ? (
        <span className="bb-muted type-meta">
          Recorded by <PersonLink person={r.recordedBy} />
        </span>
      ) : null}
    </span>
  );
}

/** Requests as a table from small screens up and as cards on phones, so status and days never need a sideways scroll. */
export function RequestList({ requests, onRetry, caption, showPerson, onOpen, actions, empty, errorTitle, meta, title, titleMeta, titleActions }: RequestListProps) {
  const rows = requests.status === "ready" ? requests.data : [];
  const columns: TableColumn<LeaveRequest>[] = [
    ...(showPerson ? [{ id: "person", header: "Person", sortValue: (r: LeaveRequest) => r.person.name.toLowerCase(), cell: (r: LeaveRequest) => <PersonLine person={r.person} /> }] : []),
    { id: "type", header: "Type", sortValue: (r) => r.type.name, cell: (r) => r.type.name },
    { id: "dates", header: "Dates", sortValue: (r) => r.startOn, cell: (r) => <Dates r={r} /> },
    { id: "days", header: "Days", numeric: true, sortValue: (r) => r.halfDays, cell: (r) => leaveDaysLabel(r.halfDays) },
    { id: "status", header: "Status", sortValue: (r) => r.status, cell: (r) => <LeaveStatusTag status={r.status} /> },
    ...(actions ? [{ id: "actions", header: "Actions", hideHeader: true, cell: (r: LeaveRequest) => <span className="flex flex-wrap justify-end gap-2">{actions(r)}</span> }] : []),
  ];
  const hasRows = requests.status === "ready" && rows.length > 0;

  return (
    <section aria-label={caption} className="flex flex-col gap-3">
      {/* Phones show the requests as rows in one card, with the head the table card would have (same markup as GroupedTable's). */}
      {hasRows ? (
        <div className="bb-tablecard bb-cut sm:hidden">
          <div className="bb-panel__head bb-tablecard__head" aria-hidden>
            <span>
              <span className="bb-label block">{caption}</span>
            </span>
            {meta ? (
              <span>
                <span className="bb-panel__meta">{meta}</span>
              </span>
            ) : null}
          </div>
          {title ? (
            <div className="bb-tablecard__title fui:hidden">
              <span className="bb-tablecard__name">
                <h2 className="bb-tablecard__heading">{title}</h2>
                {titleMeta ? <span className="bb-tablecard__meta">{titleMeta}</span> : null}
              </span>
              {titleActions ? <span className="bb-tablecard__actions">{titleActions}</span> : null}
            </div>
          ) : null}
          <ul className="m-0 flex list-none flex-col p-0" aria-label={caption}>
          {rows.map((r) => (
            <li key={r.id} className="flex flex-col gap-3 border-t border-separator p-4 first:border-t-0">
              <button type="button" className="flex min-h-11 w-full flex-col gap-2 border-0 bg-transparent p-0 text-left text-text" onClick={() => onOpen(r.id)}>
                <span className="flex flex-wrap items-center justify-between gap-2">
                  {showPerson ? <PersonLine person={r.person} /> : <span className="type-ui font-semibold">{r.type.name}</span>}
                  <LeaveStatusTag status={r.status} />
                </span>
                {showPerson ? <span className="bb-muted type-meta">{r.type.name}</span> : null}
                <Dates r={r} />
                <span className="bb-muted type-meta">{leaveDaysLabel(r.halfDays)}</span>
              </button>
              {actions ? <div className="flex flex-wrap gap-2">{actions(r)}</div> : null}
            </li>
          ))}
          </ul>
        </div>
      ) : null}
      <Table
        className={hasRows ? "max-sm:hidden" : undefined}
        caption={caption}
        columns={columns}
        rows={rows}
        meta={requests.status === "ready" ? meta : undefined}
        title={title}
        titleMeta={requests.status === "ready" ? titleMeta : undefined}
        titleActions={titleActions}
        getRowId={(r) => r.id}
        onRowClick={(r) => onOpen(r.id)}
        status={requests.status === "loading" ? "loading" : requests.status === "error" ? "error" : "ready"}
        error={requests.status === "error" ? <LeaveError title={errorTitle} message={requests.error.message} onRetry={onRetry} /> : undefined}
        empty={empty}
      />
    </section>
  );
}
