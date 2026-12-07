"use client";

import type { ReactNode } from "react";
import { CalendarDays, CircleCheck, CircleX, Clock, Download, PenLine, Users, type LucideIcon } from "lucide-react";
import type { LeaveBalance, LeaveCalendarEntry, LeaveHistoryEntry, LeaveRequest } from "@big-brain/types";
import { formatDateTime, leaveDaysLabel } from "@big-brain/shared";
import { Button, cx, LoadingRegion, Note, Skeleton, SkeletonText } from "@big-brain/ui";
import { api } from "@/shared/api/client";
import { useResource } from "@/shared/data/use-resource";
import { useDownloadFile } from "@/shared/files/use-download-file";
import { useViewer } from "@/shared/session/viewer";
import { Sheet, SheetActions } from "@/shell/sheet";
import { entryLabel, leftLabel, rangeLabel, usedLabel } from "../lib/leave-view";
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

/** A fact: a row of the icon list; with `bb-sheetnote` a card of its own. */
function Fact({ label, icon: Icon, className, children }: { label: string; icon?: LucideIcon; className?: string; children: ReactNode }) {
  return (
    <div className={cx("flex flex-col gap-0.5", className)}>
      <dt className="bb-label type-label fui:uppercase">
        {Icon ? <Icon className="bb-ico inline-block" aria-hidden /> : null}
        {label}
      </dt>
      <dd className="m-0 text-text">{children}</dd>
    </div>
  );
}

/** The days lead on a tile with who asked, the status and the dates. Each theme draws the tile its own way. */
function Lead({ r }: { r: LeaveRequest }) {
  const type = /leave$/i.test(r.type.name) ? r.type.name : `${r.type.name} leave`;
  return (
    <div className="bb-sheethero">
      <span className="flex flex-wrap items-center justify-between gap-2">
        <PersonLine person={r.person} />
        <LeaveStatusTag status={r.status} />
      </span>
      <span className="flex flex-col gap-0.5">
        <span className="bb-sheethero__label">{type}</span>
        <span className="bb-sheethero__figure">{leaveDaysLabel(r.halfDays)}</span>
      </span>
      <span className="bb-sheethero__when">
        <CalendarDays className="bb-ico" aria-hidden />
        {rangeLabel(r.startOn, r.endOn, r.part)}
      </span>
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

/**
 * FUI: one balance as a readout. The days left as a figure, a meter of the allowance (used, then pending), and the
 * used and pending days under it; the request's own leave type is marked. Standard shows the one-line row instead.
 */
function BalanceReadout({ b, asked }: { b: LeaveBalance; asked: boolean }) {
  const allowance = b.yearlyHalfDays === null ? null : Math.max(0, b.yearlyHalfDays + b.adjustmentHalfDays);
  const pct = (half: number) => (allowance ? Math.min(100, Math.max(0, (half / allowance) * 100)) : 0);
  const used = pct(b.usedHalfDays);
  const pending = Math.min(100 - used, pct(b.pendingHalfDays));
  const [figure, ...unit] = leftLabel(b).split(" ");
  return (
    <span className="bb-balread hidden fui:grid">
      <span className="bb-balread__name">
        {b.type.name}
        {asked ? <span className="bb-balread__tag">This request</span> : null}
      </span>
      <span className="bb-balread__left">
        {b.leftHalfDays === null ? (
          <b>No limit</b>
        ) : (
          <>
            <b>{figure}</b>
            <small>{unit.join(" ")} left</small>
          </>
        )}
      </span>
      {allowance ? (
        <span className="bb-balread__meter" aria-hidden>
          <i className="is-used" style={{ width: `${used}%` }} />
          <i className="is-pending" style={{ width: `${pending}%` }} />
        </span>
      ) : null}
      <span className="bb-balread__meta">{usedLabel(b)}</span>
    </span>
  );
}

function Balances({ balances, askedTypeId }: { balances: LeaveBalance[]; askedTypeId: string }) {
  return (
    <ul className="bb-sheetrows m-0 flex list-none flex-col gap-2 p-0">
      {balances.map((b) => (
        <li key={b.type.id} className={cx("flex flex-wrap items-baseline justify-between gap-x-3", b.type.id === askedTypeId && "is-asked")}>
          <span className="text-text fui:hidden">{b.type.name}</span>
          <span className="bb-muted type-meta fui:hidden">
            {leftLabel(b)} {b.leftHalfDays === null ? "" : "left"}, {usedLabel(b)}
          </span>
          <BalanceReadout b={b} asked={b.type.id === askedTypeId} />
        </li>
      ))}
    </ul>
  );
}

function Overlapping({ entries }: { entries: LeaveCalendarEntry[] }) {
  return (
    <ul className="bb-sheetrows m-0 flex list-none flex-col gap-2 p-0">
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
    <ol className="bb-sheettimeline m-0 flex list-none flex-col gap-2 p-0">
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
      <Lead r={r} />
      <dl className="bb-sheetfacts m-0">
        <Fact label="Asked" icon={Clock}>{formatDateTime(r.createdAt)}</Fact>
        {r.cover ? (
          <Fact label="Cover" icon={Users}>
            <PersonLine person={r.cover} />
          </Fact>
        ) : null}
        {r.decidedBy ? (
          <Fact label={r.status === "declined" ? "Declined by" : r.status === "approved" ? "Approved by" : "Decided by"} icon={r.status === "declined" ? CircleX : CircleCheck}>
            <PersonLink person={r.decidedBy} />
            {r.decidedAt ? `, ${formatDateTime(r.decidedAt)}` : ""}
            {r.selfApproved ? " (self-approved, the only Superadmin)" : ""}
          </Fact>
        ) : null}
        {r.recordedBy ? (
          <Fact label="Recorded by" icon={PenLine}>
            <PersonLink person={r.recordedBy} />
          </Fact>
        ) : null}
      </dl>
      <Fact label="Reason" className="bb-sheetnote">{r.reason}</Fact>
      {r.decisionNote ? <Fact label={r.status === "declined" ? "Decline reason" : "Note"} className="bb-sheetnote">{r.decisionNote}</Fact> : null}
      {attachment ? (
        <Button variant="secondary" size="sm" icon={Download} className="self-start" busy={downloading === r.id} busyLabel="Downloading..." onClick={() => void download(r.id, attachment.name, () => api.files.url(attachment.fileId, { download: true }))}>
          Download {attachment.name}
        </Button>
      ) : null}
      {(canDecide && r.status === "pending") || r.canWithdraw || r.canCancel ? (
        <SheetActions>
          <div className="flex flex-wrap gap-2">
            <RequestActionButtons request={r} actions={actions} decide={canDecide} size="md" />
          </div>
        </SheetActions>
      ) : null}
      {balances.length > 0 ? (
        <Section title={canDecide ? `${r.person.name}'s balances` : "Your balances"}>
          <Balances balances={balances} askedTypeId={r.type.id} />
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
