"use client";

import type { ReactNode } from "react";
import { Download } from "lucide-react";
import type { LeaveBalance, LeaveCalendarEntry, LeaveHistoryEntry, LeaveRequest } from "@big-brain/types";
import { formatDateTime } from "@big-brain/shared";
import { Button, LoadingRegion, Note, Skeleton, SkeletonText } from "@big-brain/ui";
import { api } from "@/shared/api/client";
import { useResource } from "@/shared/data/use-resource";
import { useDownloadFile } from "@/shared/files/use-download-file";
import { useViewer } from "@/shared/session/viewer";
import { Sheet } from "@/shell/sheet";
import { entryLabel, leftLabel, rangeLabel, requestSummary, usedLabel } from "../lib/leave-view";
import { LeaveError, LeaveStatusTag, PersonLine } from "./leave-parts";
import { PersonLink } from "@/shared/people/person-link";
import { RequestActionButtons } from "./request-actions";
import type { LeaveActions } from "./use-leave-actions";

export interface LeaveRequestSheetProps {
  /** The request to show; null closes the sheet. */
  id: string | null;
  onClose: () => void;
  actions: LeaveActions;
  /** Changes whenever a request changed, so the sheet loads it again. */
  version: number;
}

function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-0.5">
      <dt className="bb-label type-label fui:uppercase">{label}</dt>
      <dd className="m-0 text-text">{children}</dd>
    </div>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-2 border-t border-separator pt-4" aria-label={title}>
      <h3 className="type-panel-title m-0 text-text">{title}</h3>
      {children}
    </section>
  );
}

function Balances({ balances }: { balances: LeaveBalance[] }) {
  return (
    <ul className="m-0 flex list-none flex-col gap-2 p-0">
      {balances.map((b) => (
        <li key={b.type.id} className="flex flex-wrap items-baseline justify-between gap-x-3">
          <span className="text-text">{b.type.name}</span>
          <span className="bb-muted type-meta">
            {leftLabel(b)} {b.leftHalfDays === null ? "" : "left"}, {usedLabel(b)}
          </span>
        </li>
      ))}
    </ul>
  );
}

function Overlapping({ entries }: { entries: LeaveCalendarEntry[] }) {
  return (
    <ul className="m-0 flex list-none flex-col gap-2 p-0">
      {entries.map((e) => (
        <li key={e.id} className="flex flex-col">
          <span className="text-text">{entryLabel(e)}</span>
          <span className="bb-muted type-meta">
            {rangeLabel(e.startOn, e.endOn, e.part)}
            {e.status === "pending" ? ", pending" : ""}
          </span>
        </li>
      ))}
    </ul>
  );
}

function History({ entries }: { entries: LeaveHistoryEntry[] }) {
  return (
    <ol className="m-0 flex list-none flex-col gap-2 p-0">
      {entries.map((h) => (
        <li key={h.id} className="flex flex-col">
          <span className="text-text">{h.summary}</span>
          <span className="bb-muted type-meta">
            <PersonLink person={h.actor} />, {formatDateTime(h.at)}
          </span>
        </li>
      ))}
    </ol>
  );
}

function SheetSkeleton() {
  return (
    <LoadingRegion label="Loading the request" className="flex flex-col gap-4">
      <Skeleton width="50%" height={24} />
      <SkeletonText lines={["90%", "70%", "80%"]} />
      <Skeleton shape="block" height={96} />
    </LoadingRegion>
  );
}

function Body({ r, balances, overlapping, history, actions, canDecide }: { r: LeaveRequest; balances: LeaveBalance[]; overlapping: LeaveCalendarEntry[]; history: LeaveHistoryEntry[]; actions: LeaveActions; canDecide: boolean }) {
  const { download, downloading } = useDownloadFile();
  const attachment = r.attachment;
  return (
    <div className="flex flex-col gap-4 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <PersonLine person={r.person} />
        <LeaveStatusTag status={r.status} />
      </div>
      <dl className="m-0 grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Fact label="Type">{requestSummary(r)}</Fact>
        <Fact label="Dates">{rangeLabel(r.startOn, r.endOn, r.part)}</Fact>
        <Fact label="Asked">{formatDateTime(r.createdAt)}</Fact>
        {r.cover ? (
          <Fact label="Cover">
            <PersonLine person={r.cover} />
          </Fact>
        ) : null}
        {r.decidedBy ? (
          <Fact label={r.status === "declined" ? "Declined by" : r.status === "approved" ? "Approved by" : "Decided by"}>
            <PersonLink person={r.decidedBy} />
            {r.decidedAt ? `, ${formatDateTime(r.decidedAt)}` : ""}
            {r.selfApproved ? " (self-approved, the only Superadmin)" : ""}
          </Fact>
        ) : null}
        {r.recordedBy ? (
          <Fact label="Recorded by">
            <PersonLink person={r.recordedBy} />
          </Fact>
        ) : null}
      </dl>
      <Fact label="Reason">{r.reason}</Fact>
      {r.decisionNote ? <Fact label={r.status === "declined" ? "Decline reason" : "Note"}>{r.decisionNote}</Fact> : null}
      {attachment ? (
        <Button variant="secondary" size="sm" icon={Download} className="self-start" busy={downloading === r.id} busyLabel="Downloading..." onClick={() => void download(r.id, attachment.name, () => api.files.url(attachment.fileId, { download: true }))}>
          Download {attachment.name}
        </Button>
      ) : null}
      {(canDecide && r.status === "pending") || r.canWithdraw || r.canCancel ? (
        <div className="flex flex-wrap gap-2">
          <RequestActionButtons request={r} actions={actions} decide={canDecide} size="md" />
        </div>
      ) : null}
      {balances.length > 0 ? (
        <Section title={canDecide ? `${r.person.name}'s balances` : "Your balances"}>
          <Balances balances={balances} />
        </Section>
      ) : null}
      {overlapping.length > 0 ? (
        <Section title="Others off at the same time">
          <Overlapping entries={overlapping} />
        </Section>
      ) : null}
      <Section title="History">
        {history.length > 0 ? <History entries={history} /> : <Note size="body">Nothing yet.</Note>}
      </Section>
    </div>
  );
}

/** One leave request: details, the next action for the viewer, balances, overlapping leave (Superadmin) and history. */
export function LeaveRequestSheet({ id, onClose, actions, version }: LeaveRequestSheetProps) {
  const { can } = useViewer();
  const detail = useResource(() => (id ? api.leave.getRequest(id) : Promise.resolve(null)), [id, version]);
  const data = detail.status === "ready" ? detail.data : null;

  return (
    <Sheet open={id !== null} onClose={onClose} title={data ? `Leave request, ${data.request.person.name}` : "Leave request"} className="max-w-[520px]!">
      {detail.status === "loading" ? (
        <div className="p-4">
          <SheetSkeleton />
        </div>
      ) : detail.status === "error" ? (
        <div className="p-4">
          <LeaveError
            title={detail.error.code === "not_found" ? "We could not find that request" : "Could not load the request"}
            message={detail.error.code === "not_found" ? "It may have been removed, or it belongs to someone else." : detail.error.message}
            onRetry={detail.reload}
          />
        </div>
      ) : data ? (
        <Body r={data.request} balances={data.balances} overlapping={data.overlapping} history={data.history} actions={actions} canDecide={can("superadmin")} />
      ) : null}
    </Sheet>
  );
}
