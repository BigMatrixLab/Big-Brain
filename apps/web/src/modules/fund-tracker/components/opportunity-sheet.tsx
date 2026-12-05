"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { Archive, CircleCheck, ExternalLink, History, Pencil } from "lucide-react";
import type { FundOpportunity, FundOpportunityDetail } from "@big-brain/types";
import { formatDateTime, formatDayKey, formatRelative, formatTaka, FUND_OPPORTUNITY_TYPE_LABEL, FUND_STAGE_LABEL } from "@big-brain/shared";
import { Button, LoadingRegion, Skeleton, SkeletonText } from "@big-brain/ui";
import { api } from "@/shared/api/client";
import { useResource } from "@/shared/data/use-resource";
import { routes } from "@/shared/nav/routes";
import { Sheet } from "@/shell/sheet";
import { PageError } from "@/shell/states";
import { OpportunityFiles } from "./opportunity-files";
import { PersonLink } from "@/shared/people/person-link";

export interface OpportunitySheetProps {
  /** The call to show; the sheet is closed while null. */
  id: string | null;
  /** Title while loading, from the card that opened it. */
  title?: string;
  /** Bumped by the page after an edit, so the sheet reloads its history. */
  version: number;
  onClose: () => void;
  onEdit: (card: FundOpportunity) => void;
  onArchive: (card: FundOpportunity) => void;
}

/** One funding call in a side sheet: its facts, files and history, with Edit and Archive. */
export function OpportunitySheet({ id, title, version, onClose, onEdit, onArchive }: OpportunitySheetProps) {
  return (
    <Sheet open={id !== null} onClose={onClose} title={title ?? "Funding call"} className="bb-cardsheet max-w-[520px]!">
      {id ? <SheetBody id={id} version={version} onClose={onClose} onEdit={onEdit} onArchive={onArchive} /> : null}
    </Sheet>
  );
}

function Meta({ label, children, wide }: { label: string; children: ReactNode; wide?: boolean }) {
  return (
    <div className={wide ? "col-span-2 flex min-w-0 flex-col gap-0.5" : "flex min-w-0 flex-col gap-0.5"}>
      <dt className="bb-label m-0">{label}</dt>
      <dd className="m-0 min-w-0 type-ui">{children}</dd>
    </div>
  );
}

function SheetBody({ id, version, onClose, onEdit, onArchive }: { id: string; version: number } & Pick<OpportunitySheetProps, "onClose" | "onEdit" | "onArchive">) {
  const detail = useResource(() => api.fundTracker.detail(id), [id, version]);

  if (detail.status === "loading") {
    return (
      <LoadingRegion label="Loading funding call" className="bb-cardsheet flex flex-col gap-4 p-4">
        <SkeletonText lines={["60%", "40%", "50%"]} />
        <Skeleton shape="block" height={160} />
      </LoadingRegion>
    );
  }
  if (detail.status === "error") {
    return <PageError error={detail.error} onRetry={detail.reload} title="Could not open this funding call" />;
  }
  const d = detail.data;
  return (
    <div className="bb-cardsheet flex flex-col gap-5 p-4">
      <Facts card={d} />
      <div className="flex flex-wrap gap-2 border-t border-separator pt-4">
        <Button variant="secondary" icon={Pencil} onClick={() => onEdit(d)}>
          Edit details
        </Button>
        {d.stage === "approved" ? null : (
          <Button
            variant="ghost"
            icon={Archive}
            onClick={() => {
              onClose();
              onArchive(d);
            }}
          >
            Archive call
          </Button>
        )}
      </div>
      <OpportunityFiles detail={d} onChange={(next: FundOpportunityDetail) => detail.setData(next)} />
      <HistoryList detail={d} />
    </div>
  );
}

function Facts({ card }: { card: FundOpportunity }) {
  const people = [card.owner, ...card.assignees].filter((p, i, all): p is NonNullable<typeof p> => !!p && all.findIndex((x) => x?.id === p.id) === i);
  return (
    <dl className="m-0 grid grid-cols-2 gap-x-4 gap-y-3">
      <Meta label="Funder">{card.funder}</Meta>
      <Meta label="Stage">{FUND_STAGE_LABEL[card.stage]}</Meta>
      <Meta label="Expected amount">
        <span className="bb-mono">{formatTaka(card.amountPoisha)}</span>
      </Meta>
      <Meta label="Closing deadline">{card.closesOn ? formatDayKey(card.closesOn) : "No deadline"}</Meta>
      <Meta label="Type">{FUND_OPPORTUNITY_TYPE_LABEL[card.type]}</Meta>
      <Meta label="Entity">{card.entityId === "lab" ? "Lab" : "Company"}</Meta>
      <Meta label="Owner">{card.owner ? <PersonLink person={card.owner} /> : "No owner"}</Meta>
      <Meta label="Team">{people.length > 1
          ? people.slice(1).map((p, i) => (
              <span key={p.id}>
                {i > 0 ? ", " : null}
                <PersonLink person={p} />
              </span>
            ))
          : "Only the owner"}</Meta>
      <Meta label="Project">
        {card.project ? (
          <Link className="bb-link" href={routes.project(card.project.id)}>
            {card.project.name}
          </Link>
        ) : (
          "None"
        )}
      </Meta>
      {card.appliedOn ? <Meta label="Applied">{formatDayKey(card.appliedOn)}</Meta> : null}
      {card.link ? (
        <Meta label="Call page" wide>
          <a className="bb-link inline-flex max-w-full items-center gap-1" href={card.link} target="_blank" rel="noopener noreferrer">
            <span className="truncate">{card.link}</span>
            <ExternalLink className="bb-ico shrink-0" aria-hidden />
          </a>
        </Meta>
      ) : null}
      {card.stage === "approved" && card.fund ? (
        <Meta label="Fund" wide>
          <Link className="bb-link inline-flex items-center gap-1 font-semibold" href={routes.fund(card.fund.id)}>
            <CircleCheck className="bb-ico" aria-hidden />
            {card.fund.name}
            {card.fund.code ? ` (${card.fund.code})` : ""}
          </Link>
        </Meta>
      ) : null}
      {card.stage === "rejected" && card.rejectionReason ? (
        <Meta label="Why it was not funded" wide>
          {card.rejectionReason}
        </Meta>
      ) : null}
      {card.notes ? (
        <Meta label="Notes" wide>
          <span className="whitespace-pre-line">{card.notes}</span>
        </Meta>
      ) : null}
    </dl>
  );
}

function HistoryList({ detail }: { detail: FundOpportunityDetail }) {
  return (
    <section aria-labelledby="call-history" className="flex flex-col gap-3">
      <h3 id="call-history" className="bb-label m-0 flex items-center gap-1.5">
        <History className="bb-ico" aria-hidden />
        History
      </h3>
      {detail.history.length === 0 ? (
        <p className="bb-muted m-0 text-[14px]">Nothing recorded yet.</p>
      ) : (
        <ol className="m-0 flex list-none flex-col gap-2 p-0">
          {detail.history.map((e) => (
            <li key={e.id} className="flex flex-col gap-0.5 border-l-2 border-separator pl-3">
              <span className="text-[14px]">{e.summary}</span>
              <span className="type-meta text-text-muted">
                <PersonLink person={e.actor} /> ·{" "}
                <time dateTime={e.at} title={formatDateTime(e.at)}>
                  {formatRelative(e.at)}
                </time>
              </span>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
