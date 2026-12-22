"use client";

import Link from "next/link";
import { Banknote, CalendarClock, CircleCheck, CircleDashed, CircleX, Clock, Landmark, Search, Send, Target, X, type LucideIcon } from "lucide-react";
import type { FundOpportunity, FundOpportunityStage, FundOpportunityType } from "@big-brain/types";
import { deadlineState, dhakaDayKey, formatDayKey, formatMoney, formatMoneyCompact, formatMoneyTotals, FUND_OPPORTUNITY_TYPE_LABEL, FUND_STAGE_LABEL, FUND_STAGES } from "@big-brain/shared";
import type { ReactNode } from "react";
import { Button, FilterSheet, MiniRanks, MiniSplit, SearchField, Select, StatCard, StatusTag, type KanbanCardData, type StatusTone } from "@big-brain/ui";
import { routes } from "@/shared/nav/routes";
import type { TrackerSummary } from "../lib/tracker-view";
import { totalIn, useUsdRates } from "../lib/usd-rates";

/*
 * The Fund tracker's views, for both themes: the KPI row, the board card as on a project board,
 * and the list view's cells.
 */

const TYPE_COLOR: Record<FundOpportunityType, string> = {
  grant: "var(--chart-1)",
  fellowship: "var(--chart-2)",
  award: "var(--chart-3)",
  investment: "var(--chart-4)",
  contract: "var(--chart-6)",
  other: "var(--chart-muted)",
};

const ENTITY_COLOR = { lab: "var(--chart-5)", solutions: "var(--accent)" } as const;

export const STAGE_TONE: Record<FundOpportunityStage, StatusTone> = { found: "neutral", applying: "amber", applied: "signal", approved: "done", rejected: "red" };
export const STAGE_ICON: Record<FundOpportunityStage, LucideIcon> = { found: Search, applying: CircleDashed, applied: Send, approved: CircleCheck, rejected: CircleX };

export const entityName = (c: FundOpportunity) => (c.entityId === "lab" ? "Lab" : "Company");

/** Everyone on a call for the card avatars: the owner first, then the assignees. */
export function team(c: FundOpportunity) {
  return [...(c.owner ? [c.owner] : []), ...c.assignees].map((p) => ({ id: p.id, name: p.name, role: { name: p.role.name, color: p.role.color }, avatarUrl: p.avatarUrl }));
}

/** The decision or the applied date at the foot of a board card; open calls show their deadline as a due date instead. */
function CardOutcome({ card }: { card: FundOpportunity }) {
  if (card.stage === "approved" && card.fund) {
    return (
      <Link className="bb-link type-meta inline-flex items-center gap-1 font-semibold" href={routes.fund(card.fund.id)}>
        <CircleCheck className="bb-ico" aria-hidden />
        Open fund{card.fund.code ? ` ${card.fund.code}` : ""}
      </Link>
    );
  }
  if (card.stage === "rejected") {
    return (
      <StatusTag tone="red" icon={CircleX}>
        Not funded{card.rejectionReason ? `: ${card.rejectionReason}` : ""}
      </StatusTag>
    );
  }
  if (card.stage === "applied" && card.appliedOn) return <span className="bb-muted type-meta">Applied {formatDayKey(card.appliedOn)}</span>;
  return null;
}

const shortDay = (day: string) => formatDayKey(day).replace(/^\w+ /, "");

/** The status line at the start of a card's foot: applied, approved or not funded. Open calls show their deadline instead. */
function CardStatus({ card }: { card: FundOpportunity }) {
  if (card.stage === "applied") {
    return (
      <span>
        <Send className="bb-ico" aria-hidden />
        {card.appliedOn ? `Applied ${shortDay(card.appliedOn)}` : "Applied"}
      </span>
    );
  }
  if (card.stage === "approved") {
    return (
      <span className="is-done">
        <CircleCheck className="bb-ico" aria-hidden />
        {/* With the year, like the applied date: a call approved last year should not read as next month. */}
        {card.decidedAt ? `Approved ${shortDay(dhakaDayKey(card.decidedAt))}` : "Approved"}
      </span>
    );
  }
  if (card.stage === "rejected") {
    return (
      <span className="is-overdue">
        <CircleX className="bb-ico" aria-hidden />
        Not funded
      </span>
    );
  }
  return null;
}

/**
 * FUI board card, laid out like a project board card: colour labels (type, entity), the title and funder,
 * the expected amount as a readout, then the deadline or status with the owner. The reference line names
 * the type and entity in words; a rejected call shows its reason, an approved one links to its fund.
 */
export function boardCard(c: FundOpportunity): KanbanCardData {
  const open = c.stage === "found" || c.stage === "applying";
  return {
    id: c.id,
    title: c.title,
    subtitle: c.funder,
    figure: formatMoney(c.amountPoisha, c.currency),
    ref: `${FUND_OPPORTUNITY_TYPE_LABEL[c.type]} · ${entityName(c)}`,
    labels: [
      { id: `type-${c.type}`, name: FUND_OPPORTUNITY_TYPE_LABEL[c.type], color: TYPE_COLOR[c.type] },
      { id: `entity-${c.entityId}`, name: entityName(c), color: ENTITY_COLOR[c.entityId] },
    ],
    meta: open ? undefined : <CardStatus card={c} />,
    // The call closes at the end of its day in Dhaka (23:59, UTC+6).
    dueAt: open && c.closesOn ? `${c.closesOn}T17:59:00Z` : null,
    assignees: team(c),
    extra:
      c.stage === "approved" && c.fund ? (
        <Link className="bb-link type-meta inline-flex items-center gap-1 font-semibold" href={routes.fund(c.fund.id)}>
          Open fund{c.fund.code ? ` ${c.fund.code}` : ""}
        </Link>
      ) : c.stage === "rejected" && c.rejectionReason ? (
        <p className="bb-kcard__note m-0">{c.rejectionReason}</p>
      ) : undefined,
  };
}

/** KPI row: pipeline by stage, approved this year, success rate, and the next deadline. */
export function TrackerStats({ cards, summary, loading, today }: { cards: readonly FundOpportunity[]; summary: TrackerSummary; loading: boolean; today: string }) {
  const rates = useUsdRates();
  const grid = "grid grid-cols-1 gap-3 sm:grid-cols-2 sm:gap-4 xl:grid-cols-4";
  if (loading) {
    return (
      <section aria-label="Pipeline summary" className={grid}>
        {[
          ["In the pipeline", Landmark],
          ["Approved this year", Banknote],
          ["Success rate", Target],
          ["Next deadline", CalendarClock],
        ].map(([label, icon]) => (
          <StatCard key={label as string} label={label as string} value="" icon={icon as typeof Landmark} loading />
        ))}
      </section>
    );
  }
  const count = (s: FundOpportunityStage) => cards.filter((c) => c.stage === s).length;
  const approved = count("approved");
  const rejected = count("rejected");
  // The same calls the "Approved this year" figure counts.
  const funds = cards.filter((c) => c.stage === "approved" && (c.decidedAt ?? "").startsWith(today.slice(0, 4)));
  // Calls in several currencies do not fit side by side: one figure in taka, the parts in the tooltip.
  const pipelineParts = formatMoneyTotals(summary.pipelineTotals) || formatMoneyTotals([["BDT", 0]]);
  const foreign = summary.pipelineTotals.some(([code]) => code !== "BDT");
  const pipelineBdt = rates && foreign ? totalIn(summary.pipelineTotals, rates, "BDT") : null;
  return (
    <section aria-label="Pipeline summary" className={grid}>
      <StatCard
        label="In the pipeline"
        icon={Landmark}
        className="bb-stat--stack"
        value={pipelineBdt !== null ? <span title={`${pipelineParts}, at today's exchange rates`}>{formatMoneyCompact(pipelineBdt, "BDT")}</span> : pipelineParts}
        tabular
        footer={
          <span className="bb-muted">
            {summary.pipelineCount} open calls{pipelineBdt !== null ? " · converted to BDT" : ""}
          </span>
        }
        chart={
          summary.pipelineCount > 0 ? (
            <MiniRanks
              keepOrder
              showMore={false}
              max={summary.pipelineCount}
              label="Open calls by stage"
              rows={[
                { id: "found", label: "Found", value: count("found"), tone: "muted" },
                { id: "applying", label: "Applying", value: count("applying"), tone: "attention" },
                { id: "applied", label: "Applied", value: count("applied"), tone: "accent" },
              ]}
            />
          ) : null
        }
      />
      <StatCard
        label="Approved this year"
        icon={Banknote}
        tone="success"
        className="bb-stat--stack"
        value={formatMoneyTotals(summary.approvedTotals) || formatMoneyTotals([["BDT", 0]])}
        tabular
        footer={<span className="bb-muted">{summary.approvedCount === 1 ? "1 fund opened" : `${summary.approvedCount} funds opened`}</span>}
        chart={funds.some((f) => f.currency === "BDT") ? <MiniRanks rows={funds.filter((f) => f.currency === "BDT").map((f) => ({ id: f.id, label: f.title, value: Math.round(f.amountPoisha / 1_00_000_00) }))} tone="success" formatValue={(n) => `৳${n} lakh`} label="Approved calls, in lakh" /> : null}
      />
      <StatCard
        label="Success rate"
        icon={Target}
        tone={summary.successPct === null ? "muted" : summary.successPct >= 50 ? "success" : "attention"}
        value={summary.successPct === null ? "-" : `${summary.successPct}%`}
        footer={<span className="bb-muted">{summary.decided} decided</span>}
        chart={
          summary.decided > 0 ? (
            <MiniSplit
              label={`${approved} approved, ${rejected} rejected`}
              parts={[
                { id: "approved", label: "Approved", value: approved, tone: "success" },
                { id: "rejected", label: "Rejected", value: rejected, tone: "danger" },
              ]}
            />
          ) : null
        }
      />
      <StatCard
        label="Next deadline"
        icon={CalendarClock}
        tone={summary.next ? "attention" : "muted"}
        className="bb-stat--stack"
        value={summary.next ? formatDayKey(summary.next.closesOn).replace(/^\w+ /, "") : "None"}
        footer={<span className="bb-muted">{summary.next ? summary.next.title : "No open deadlines"}</span>}
      />
    </section>
  );
}

/** Deadline, applied date or decision, for the list. */
export function DateCell({ c, today }: { c: FundOpportunity; today: string }) {
  if (c.stage === "approved" || c.stage === "rejected") return <CardOutcome card={c} />;
  if (c.stage === "applied") return c.appliedOn ? <span className="whitespace-nowrap">Applied {formatDayKey(c.appliedOn)}</span> : <span className="bb-muted">Applied</span>;
  if (!c.closesOn) return <span className="bb-muted">No deadline</span>;
  const state = deadlineState(c.closesOn, today);
  if (state === "overdue") return <StatusTag tone="red" icon={Clock}>Closed {formatDayKey(c.closesOn)}</StatusTag>;
  if (state === "soon" || state === "today") return <StatusTag tone="amber" icon={Clock}>{state === "today" ? "Closes today" : `Closes ${formatDayKey(c.closesOn)}`}</StatusTag>;
  return <span className="whitespace-nowrap">Closes {formatDayKey(c.closesOn)}</span>;
}

// ---------- Filters ----------

export interface CallFilters {
  q: string;
  stage: FundOpportunityStage | "";
  type: FundOpportunityType | "";
  /** A person id (owner or assignee), "none" for calls nobody owns, or "" for anyone. */
  owner: string;
}

export const NO_CALL_FILTERS: CallFilters = { q: "", stage: "", type: "", owner: "" };

export function isFiltered(f: CallFilters): boolean {
  return Boolean(f.q.trim() || f.stage || f.type || f.owner);
}

/** Calls matching the search (title, funder, notes) and the stage, type and owner filters. */
export function filterCalls(cards: readonly FundOpportunity[], f: CallFilters): FundOpportunity[] {
  const q = f.q.trim().toLowerCase();
  return cards.filter(
    (c) =>
      (!q || [c.title, c.funder, c.notes ?? "", c.project?.name ?? ""].some((s) => s.toLowerCase().includes(q))) &&
      (!f.stage || c.stage === f.stage) &&
      (!f.type || c.type === f.type) &&
      (!f.owner || (f.owner === "none" ? c.owner === null : c.owner?.id === f.owner || c.assignees.some((p) => p.id === f.owner))),
  );
}

/** Search, stage, type and owner, with the view switch at the end of the row. */
export function TrackerFilters({
  cards,
  filters,
  onChange,
  shown,
  view,
}: {
  cards: readonly FundOpportunity[];
  filters: CallFilters;
  onChange: (next: CallFilters) => void;
  /** Calls left after filtering. */
  shown: number;
  /** The Board / List switch. */
  view: ReactNode;
}) {
  const owners = [...new Map(cards.flatMap((c) => [...(c.owner ? [c.owner] : []), ...c.assignees]).map((p) => [p.id, p.name])).entries()]
    .map(([value, label]) => ({ value, label }))
    .sort((a, b) => a.label.localeCompare(b.label));
  const set = <K extends keyof CallFilters>(key: K, value: CallFilters[K]) => onChange({ ...filters, [key]: value });
  const filtered = isFiltered(filters);
  const filterFields = (
    <>
        <Select
          label="Stage"
          value={filters.stage}
          onChange={(e) => set("stage", e.currentTarget.value as CallFilters["stage"])}
          options={[{ value: "", label: "All stages" }, ...FUND_STAGES.map((s) => ({ value: s, label: FUND_STAGE_LABEL[s] }))]}
        />
        <Select
          label="Type"
          value={filters.type}
          onChange={(e) => set("type", e.currentTarget.value as CallFilters["type"])}
          options={[{ value: "", label: "All types" }, ...(Object.keys(FUND_OPPORTUNITY_TYPE_LABEL) as FundOpportunityType[]).map((t) => ({ value: t, label: FUND_OPPORTUNITY_TYPE_LABEL[t] }))]}
        />
        <Select
          label="Person"
          value={filters.owner}
          onChange={(e) => set("owner", e.currentTarget.value)}
          options={[{ value: "", label: "Anyone" }, ...owners, { value: "none", label: "No owner" }]}
        />
    </>
  );
  return (
    <div className="flex flex-col gap-1">
      <div role="search" aria-label="Filter funding calls" className="grid grid-cols-2 items-end gap-3 lg:grid-cols-[minmax(0,1.6fr)_repeat(3,minmax(0,1fr))_auto]">
        <div className="col-span-2 flex items-end gap-2 lg:col-span-1 lg:block">
          <div className="flex min-w-0 flex-1 flex-col gap-1.5">
            <label htmlFor="calls-search" className="bb-label">
            Search
          </label>
          <SearchField id="calls-search" label="Search funding calls" placeholder="Call, funder or notes" value={filters.q} onValueChange={(v) => set("q", v)} className="w-full" />
          </div>
          <FilterSheet activeCount={[filters.stage, filters.type, filters.owner].filter(Boolean).length} onClear={() => onChange(NO_CALL_FILTERS)} className="md:hidden">
            <div className="flex flex-col gap-3">{filterFields}</div>
          </FilterSheet>
        </div>
        <div className="hidden md:contents">{filterFields}</div>
        <div className="col-span-2 flex justify-end lg:col-span-1">{view}</div>
      </div>
      {/* Only while filtering, so the filters sit close to the board or list otherwise. */}
      <p className="bb-sr" aria-live="polite">
        {filtered ? `${shown} of ${cards.length} ${cards.length === 1 ? "call" : "calls"} match` : ""}
      </p>
      {filtered ? (
        <div className="flex min-h-6 items-center justify-between gap-3">
          {/* The live region above announces the count; this copy is for sighted readers. */}
          <span className="bb-muted type-meta" aria-hidden>{`${shown} of ${cards.length} ${cards.length === 1 ? "call" : "calls"} match`}</span>
          <Button size="sm" variant="ghost" icon={X} onClick={() => onChange(NO_CALL_FILTERS)}>
            Clear filters
          </Button>
        </div>
      ) : null}
    </div>
  );
}
