"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { Archive, CalendarClock, CircleCheck, ExternalLink, FolderKanban, Globe, History, Landmark, Pencil, Send, User, Users } from "lucide-react";
import type { FundOpportunity, FundOpportunityDetail } from "@big-brain/types";
import { deadlineState, dhakaDayKey, formatDateTime, formatDayKey, currencySymbol, formatMoney, formatRelative, FUND_OPPORTUNITY_TYPE_LABEL, FUND_STAGE_LABEL } from "@big-brain/shared";
import { Button, cx, LoadingRegion, Note, Skeleton, SkeletonText, StatusTag } from "@big-brain/ui";
import { api } from "@/shared/api/client";
import { useResource } from "@/shared/data/use-resource";
import { routes } from "@/shared/nav/routes";
import { Sheet, SheetActions } from "@/shell/sheet";
import { PageError } from "@/shell/states";
import { OpportunityFiles } from "./opportunity-files";
import { STAGE_ICON, STAGE_TONE } from "./tracker-views";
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
    <Sheet open={id !== null} onClose={onClose} title={title ?? "Funding call"} className="max-w-[520px]!">
      {id ? <SheetBody id={id} version={version} onClose={onClose} onEdit={onEdit} onArchive={onArchive} /> : null}
    </Sheet>
  );
}

function SheetBody({ id, version, onClose, onEdit, onArchive }: { id: string; version: number } & Pick<OpportunitySheetProps, "onClose" | "onEdit" | "onArchive">) {
  const detail = useResource(() => api.fundTracker.detail(id), [id, version]);

  if (detail.status === "loading") {
    return (
      <LoadingRegion label="Loading funding call" className="flex flex-col gap-4 p-4">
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
    <div className="flex flex-col gap-5 p-4">
      <Facts card={d} />
      <SheetActions>
      <div className="flex flex-wrap gap-2 border-t border-separator pt-4">
        <Button variant="secondary" icon={Pencil} onClick={() => onEdit(d)}>
          Edit details
        </Button>
        {d.stage === "approved" ? null : (
          <Button
            // The same button as Edit details, in both themes.
            variant="secondary"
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
      </SheetActions>
      <OpportunityFiles detail={d} onChange={(next: FundOpportunityDetail) => detail.setData(next)} />
      <HistoryList detail={d} />
    </div>
  );
}

/** Standard: the deadline as a line under the amount, amber within a week, red once it has passed. */
function Deadline({ card }: { card: FundOpportunity }) {
  if (card.stage === "approved" || card.stage === "rejected") return null;
  if (card.stage === "applied") {
    return (
      <span className="bb-callhero__when">
        <Send className="bb-ico" aria-hidden />
        {card.appliedOn ? `Applied ${formatDayKey(card.appliedOn)}` : "Applied"}
      </span>
    );
  }
  if (!card.closesOn) {
    return (
      <span className="bb-callhero__when">
        <CalendarClock className="bb-ico" aria-hidden />
        No deadline
      </span>
    );
  }
  const today = dhakaDayKey(new Date());
  const state = deadlineState(card.closesOn, today);
  const days = Math.round((Date.parse(card.closesOn) - Date.parse(today)) / 86_400_000);
  const left =
    state === "overdue"
      ? `Overdue ${-days} ${days === -1 ? "day" : "days"}`
      : days === 0
        ? "Closes today"
        : days === 1
          ? "Closes tomorrow"
          : `${days} days left`;
  return (
    <span className={cx("bb-callhero__when", (state === "soon" || state === "today") && "is-soon", state === "overdue" && "is-late")}>
      <CalendarClock className="bb-ico" aria-hidden />
      {formatDayKey(card.closesOn)}
      <span className="bb-callhero__left">{left}</span>
    </span>
  );
}

/** The amount leads with the stage, then the details as an icon list. Each theme draws it its own way. */
function ModernFacts({ card, team }: { card: FundOpportunity; team: ReactNode }) {
  const symbol = currencySymbol(card.currency);
  const figure = formatMoney(card.amountPoisha, card.currency).replace(symbol, "").trim();
  return (
    <div className="flex flex-col gap-4">
      <div className="bb-callhero">
        <span className="flex flex-wrap items-center gap-2">
          <StatusTag tone={STAGE_TONE[card.stage]} icon={STAGE_ICON[card.stage]}>
            {FUND_STAGE_LABEL[card.stage]}
          </StatusTag>
          <span className="bb-callhero__kind">
            {FUND_OPPORTUNITY_TYPE_LABEL[card.type]} · {card.entityId === "lab" ? "Lab" : "Company"}
          </span>
        </span>
        <span className="flex flex-col gap-0.5">
          <span className="bb-callhero__label">Expected amount{card.currency === "BDT" ? "" : ` in ${card.currency}`}</span>
          <span className="bb-callhero__amount">
            <small>{symbol}</small>
            {figure}
          </span>
        </span>
        <Deadline card={card} />
      </div>
      <dl className="bb-kv bb-callfacts m-0 min-w-0">
        <dt>
          <Landmark className="bb-ico" aria-hidden />
          Funder
        </dt>
        <dd>{card.funder}</dd>
        <dt>
          <User className="bb-ico" aria-hidden />
          Owner
        </dt>
        <dd>{card.owner ? <PersonLink person={card.owner} /> : "No owner"}</dd>
        <dt>
          <Users className="bb-ico" aria-hidden />
          Team
        </dt>
        <dd>{team}</dd>
        <dt>
          <FolderKanban className="bb-ico" aria-hidden />
          Project
        </dt>
        <dd>
          {card.project ? (
            <Link className="bb-link" href={routes.project(card.project.id)}>
              {card.project.name}
            </Link>
          ) : (
            <span className="bb-muted">None</span>
          )}
        </dd>
        {card.closesOn && (card.stage === "approved" || card.stage === "rejected" || card.stage === "applied") ? (
          <>
            <dt>
              <CalendarClock className="bb-ico" aria-hidden />
              Deadline
            </dt>
            <dd>{formatDayKey(card.closesOn)}</dd>
          </>
        ) : null}
        {card.appliedOn && card.stage !== "applied" ? (
          <>
            <dt>
              <Send className="bb-ico" aria-hidden />
              Applied
            </dt>
            <dd>{formatDayKey(card.appliedOn)}</dd>
          </>
        ) : null}
        {card.link ? (
          <>
            <dt>
              <Globe className="bb-ico" aria-hidden />
              Call page
            </dt>
            <dd className="min-w-0">
              <a className="bb-link inline-flex max-w-full items-center gap-1" href={card.link} target="_blank" rel="noopener noreferrer">
                <span className="truncate">{card.link.replace(/^https?:\/\/(www\.)?/, "")}</span>
                <ExternalLink className="bb-ico shrink-0" aria-hidden />
              </a>
            </dd>
          </>
        ) : null}
        {card.stage === "approved" && card.fund ? (
          <>
            <dt>
              <CircleCheck className="bb-ico" aria-hidden />
              Fund
            </dt>
            <dd>
              <Link className="bb-link font-semibold" href={routes.fund(card.fund.id)}>
                {card.fund.name}
                {card.fund.code ? ` (${card.fund.code})` : ""}
              </Link>
            </dd>
          </>
        ) : null}
      </dl>
      {card.stage === "rejected" && card.rejectionReason ? (
        <div className="bb-callnote is-late">
          <span className="bb-callnote__label">Why it was not funded</span>
          {card.rejectionReason}
        </div>
      ) : null}
      {card.notes ? (
        <div className="bb-callnote">
          <span className="bb-callnote__label">Notes</span>
          <span className="whitespace-pre-line">{card.notes}</span>
        </div>
      ) : null}
    </div>
  );
}

function Facts({ card }: { card: FundOpportunity }) {
  const people = [card.owner, ...card.assignees].filter((p, i, all): p is NonNullable<typeof p> => !!p && all.findIndex((x) => x?.id === p.id) === i);
  const team =
    people.length > 1
      ? people.slice(1).map((p, i) => (
          <span key={p.id}>
            {i > 0 ? ", " : null}
            <PersonLink person={p} />
          </span>
        ))
      : "Only the owner";
  return <ModernFacts card={card} team={team} />;
}

function HistoryList({ detail }: { detail: FundOpportunityDetail }) {
  return (
    <section aria-labelledby="call-history" className="flex flex-col gap-3">
      <h3 id="call-history" className="bb-label m-0 flex items-center gap-1.5">
        <History className="bb-ico" aria-hidden />
        History
      </h3>
      {detail.history.length === 0 ? (
        <Note size="small">Nothing recorded yet.</Note>
      ) : (
        <ol className="bb-callhistory m-0 flex list-none flex-col gap-2 p-0">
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
