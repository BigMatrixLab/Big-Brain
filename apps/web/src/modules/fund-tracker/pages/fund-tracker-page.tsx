"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ChevronLeft, ChevronRight, CircleCheck, CircleX, Clock, Columns3, List, Plus, Undo2 } from "lucide-react";
import type { FundOpportunity } from "@big-brain/types";
import { deadlineState, dhakaDayKey, formatDayKey, formatTaka, formatTakaCompact, FUND_OPPORTUNITY_TYPE_LABEL, FUND_STAGE_HINT, FUND_STAGE_LABEL, FUND_STAGES } from "@big-brain/shared";
import { Button, Chip, EmptyState, KanbanLane, SegmentedControl, StatusTag, useLaneReorder, useToast, type KanbanCardData, type KanbanLaneAction, type KanbanLaneRef } from "@big-brain/ui";
import { api } from "@/shared/api/client";
import { useResource } from "@/shared/data/use-resource";
import { routes } from "@/shared/nav/routes";
import { useEntityFilter } from "@/shell/entity-filter";
import { PageHeader, usePageTitle } from "@/shell/page-header";
import { NoAccess, PageError, RequireLevel } from "@/shell/states";
import { ApproveModal, RejectModal } from "../components/decision-modals";
import { OpportunityFormModal } from "../components/opportunity-form-modal";
import { OpportunitySheet } from "../components/opportunity-sheet";
import { boardCard, team, filterCalls, isFiltered, NO_CALL_FILTERS, TrackerFilters, TrackerStats, TrackerTable, type CallFilters } from "../components/tracker-views";
import { byLane, laneTotal, summarize } from "../lib/tracker-view";
import { useAppearance } from "@/shared/theme/theme-provider";
import { useQueryParams } from "@/shared/nav/use-query-params";

/** Fund tracker: funding calls from Found to Approved (opens a fund in Finance) or Rejected. Superadmin only. */
export default function FundTrackerPage() {
  return (
    <RequireLevel level="superadmin" fallback={<TrackerNoAccess />}>
      <Tracker />
    </RequireLevel>
  );
}

function TrackerNoAccess() {
  usePageTitle("Fund tracker");
  return <NoAccess>The Fund tracker is limited to Superadmins.</NoAccess>;
}

/** The tags at the foot of a card: type, entity, then the deadline or the decision. */
function CardExtra({ card, today }: { card: FundOpportunity; today: string }) {
  const deadline = deadlineState(card.closesOn, today);
  return (
    <>
      <Chip label={FUND_OPPORTUNITY_TYPE_LABEL[card.type]} />
      <Chip label={card.entityId === "lab" ? "Lab" : "Company"} />
      {card.stage === "approved" && card.fund ? (
        <Link className="bb-link type-meta inline-flex items-center gap-1 font-semibold" href={routes.fund(card.fund.id)}>
          <CircleCheck className="bb-ico" aria-hidden />
          Open fund{card.fund.code ? ` ${card.fund.code}` : ""}
        </Link>
      ) : card.stage === "rejected" ? (
        <StatusTag tone="red" icon={CircleX}>
          Not funded{card.rejectionReason ? `: ${card.rejectionReason}` : ""}
        </StatusTag>
      ) : card.stage === "applied" && card.appliedOn ? (
        <span className="bb-muted type-meta">Applied {formatDayKey(card.appliedOn)}</span>
      ) : deadline === "overdue" ? (
        <StatusTag tone="red" icon={Clock}>
          Closed {formatDayKey(card.closesOn ?? "")}
        </StatusTag>
      ) : deadline === "soon" || deadline === "today" ? (
        <StatusTag tone="amber" icon={Clock}>
          {deadline === "today" ? "Closes today" : `Closes ${formatDayKey(card.closesOn ?? "")}`}
        </StatusTag>
      ) : card.closesOn ? (
        <span className="bb-muted type-meta">Closes {formatDayKey(card.closesOn)}</span>
      ) : null}
    </>
  );
}

type View = "board" | "table";
const VIEW_KEY = "bb.fundTracker.view";
const LANES_KEY = "bb.fundTracker.lanes";
type FundStage = (typeof FUND_STAGES)[number];

/** The saved lane order, when it is a full, valid list of the stages; otherwise the default order. */
function readLaneOrder(): FundStage[] {
  try {
    const saved: unknown = JSON.parse(globalThis.localStorage?.getItem(LANES_KEY) ?? "null");
    if (Array.isArray(saved) && saved.length === FUND_STAGES.length && FUND_STAGES.every((s) => saved.includes(s))) return saved as FundStage[];
  } catch {
    // Unreadable or blocked storage: the default order.
  }
  return [...FUND_STAGES];
}

function readView(): View {
  try {
    return globalThis.localStorage?.getItem(VIEW_KEY) === "table" ? "table" : "board";
  } catch {
    return "board";
  }
}

function Tracker() {
  const router = useRouter();
  const { toast } = useToast();
  const { entity } = useEntityFilter();
  const today = dhakaDayKey(Date.now());
  const board = useResource(() => api.fundTracker.list({ entity }), [entity]);
  const [editing, setEditing] = useState<FundOpportunity | "new" | null>(null);
  const [approving, setApproving] = useState<FundOpportunity | null>(null);
  const [rejecting, setRejecting] = useState<FundOpportunity | null>(null);
  // The open card lives in the URL (?card=), so deadline reminders can link straight to it.
  const [params, updateParams] = useQueryParams();
  const openId = params.get("card");
  const openCard = (id: string | null) => updateParams({ card: id });
  const [sheetVersion, setSheetVersion] = useState(0);
  const fui = useAppearance().theme === "fui";
  const [view, setView] = useState<View>("board");
  useEffect(() => setView(readView()), []);
  const changeView = (next: View) => {
    setView(next);
    try {
      globalThis.localStorage?.setItem(VIEW_KEY, next);
    } catch {
      // Remembering the view is a convenience; private windows may block it.
    }
  };

  const cards = useMemo(() => (board.status === "ready" ? board.data : []), [board.status, board.data]);
  const [filters, setFilters] = useState<CallFilters>(NO_CALL_FILTERS);
  const filtered = isFiltered(filters);
  // Filters narrow the board and the table; the KPI cards always count every call.
  const shown = useMemo(() => filterCalls(cards, filters), [cards, filters]);
  const lanes = byLane(shown);

  // Lane order is a view setting: the stages stay the same, each person arranges them as they like (kept in this browser).
  const [laneOrder, setLaneOrder] = useState<FundStage[]>([...FUND_STAGES]);
  useEffect(() => setLaneOrder(readLaneOrder()), []);
  const moveLaneTo = (stage: FundStage, to: number) => {
    setLaneOrder((order) => {
      const from = order.indexOf(stage);
      if (from < 0 || to < 0 || to >= order.length || to === from) return order;
      const next = [...order];
      next.splice(from, 1);
      next.splice(to, 0, stage);
      try {
        globalThis.localStorage?.setItem(LANES_KEY, JSON.stringify(next));
      } catch {
        // Remembering the order is a convenience; private windows may block it.
      }
      return next;
    });
  };
  const laneReorder = useLaneReorder({ laneIds: laneOrder, onReorder: (id, to) => moveLaneTo(id as FundStage, to) });
  const laneActions = (index: number): KanbanLaneAction[] => [
    { id: "left", label: "Move lane left", icon: ChevronLeft, disabled: index === 0 },
    { id: "right", label: "Move lane right", icon: ChevronRight, disabled: index === laneOrder.length - 1 },
  ];
  const onLaneAction = (laneId: string, actionId: string) => {
    const index = laneOrder.indexOf(laneId as FundStage);
    moveLaneTo(laneId as FundStage, actionId === "left" ? index - 1 : index + 1);
  };
  const laneRefs: KanbanLaneRef[] = laneOrder.map((s) => ({ id: s, name: FUND_STAGE_LABEL[s], count: lanes[s].length }));
  const summary = summarize(cards, today);

  const replace = (updated: FundOpportunity) => board.setData((rows) => [...rows.filter((r) => r.id !== updated.id), updated]);

  const move = async (cardId: string, toLane: string, index: number) => {
    const card = cards.find((c) => c.id === cardId);
    if (!card || (card.stage === toLane && toLane !== "found" && toLane !== "applying" && toLane !== "applied")) return;
    if (card.stage === "approved") {
      toast({ tone: "info", title: "This call is approved", description: "Its fund is open in Finance. Close the fund there instead." });
      return;
    }
    if (toLane === "approved") return setApproving(card);
    if (toLane === "rejected" && card.stage !== "rejected") return setRejecting(card);
    try {
      replace(await api.fundTracker.move(card.id, { stage: toLane as "found" | "applying" | "applied" | "rejected", index }));
    } catch (error) {
      toast({ tone: "danger", title: "Not moved", description: error instanceof Error ? error.message : "Try again in a moment." });
      board.reload();
    }
  };

  const archive = async (card: FundOpportunity) => {
    setEditing(null);
    if (openId === card.id) openCard(null);
    try {
      await api.fundTracker.archive(card.id);
      board.setData((rows) => rows.filter((r) => r.id !== card.id));
      toast({
        tone: "info",
        icon: Undo2,
        title: `${card.title} archived`,
        onUndo: () => void api.fundTracker.restore(card.id).then(replace, () => toast({ tone: "danger", title: "Could not bring it back", description: "Reload the page and try again." })),
      });
    } catch (error) {
      toast({ tone: "danger", title: "Not archived", description: error instanceof Error ? error.message : "Try again in a moment." });
    }
  };

  const toCard = (c: FundOpportunity): KanbanCardData => (fui ? boardCard(c) : {
    id: c.id,
    title: c.title,
    subtitle: c.funder,
    figure: formatTaka(c.amountPoisha),
    assignees: team(c),
    extra: <CardExtra card={c} today={today} />,
  });

  return (
    <>
      <div className="bb-cq">
      <PageHeader
        title="Fund tracker"
        breadcrumbs={[{ label: "Finance", href: routes.finance }]}
        description="Funding calls from found to approved. Approving a call opens it as a fund in Finance."
        actions={
          <Button variant="solid" icon={Plus} onClick={() => setEditing("new")}>
            Add call
          </Button>
        }
      />
      {board.status === "error" ? (
        <PageError error={board.error} onRetry={board.reload} title="Could not load the Fund tracker" />
      ) : (
        <div className="flex flex-col gap-4">
          {fui ? (
            <TrackerStats cards={cards} summary={summary} loading={board.status === "loading"} today={today} />
          ) : (
          <section aria-label="Pipeline summary" className="bb-panel bb-cut bb-fundsum flex flex-wrap gap-x-8 gap-y-2 px-4 py-3 type-ui">
            <span>
              <span className="bb-muted">In the pipeline </span>
              <span className="bb-mono font-semibold">{formatTakaCompact(summary.pipelinePoisha)}</span>
              <span className="bb-muted"> · {summary.pipelineCount} calls</span>
            </span>
            <span>
              <span className="bb-muted">Approved this year </span>
              <span className="bb-mono font-semibold text-success">{formatTakaCompact(summary.approvedPoisha)}</span>
              <span className="bb-muted"> · {summary.approvedCount} funds opened</span>
            </span>
            <span>
              <span className="bb-muted">Success rate </span>
              <span className="bb-mono font-semibold">{summary.successPct === null ? "-" : `${summary.successPct}%`}</span>
              <span className="bb-muted"> · {summary.decided} decided</span>
            </span>
            <span>
              <span className="bb-muted">Next deadline </span>
              {summary.next ? (
                <>
                  <span className="font-semibold text-attention">{formatDayKey(summary.next.closesOn)}</span>
                  <span className="bb-muted"> · {summary.next.title}</span>
                </>
              ) : (
                <span className="bb-muted">None</span>
              )}
            </span>
          </section>
          )}
          <TrackerFilters
            cards={cards}
            filters={filters}
            onChange={setFilters}
            shown={shown.length}
            view={
              <SegmentedControl<View>
                label="View"
                value={view}
                onValueChange={changeView}
                options={[
                  { value: "board", label: "Board", icon: Columns3 },
                  { value: "table", label: "Table", icon: List },
                ]}
              />
            }
          />
          {board.status === "ready" && cards.length === 0 ? (
            <EmptyState
              icon={Plus}
              title="No funding calls yet"
              panel
              action={
                <Button icon={Plus} onClick={() => setEditing("new")}>
                  Add call
                </Button>
              }
            >
              Add a grant, fellowship or tender you might apply for, then move it along as the application goes.
            </EmptyState>
          ) : view === "table" ? (
            <TrackerTable cards={shown} loading={board.status === "loading"} today={today} onOpen={(c) => openCard(c.id)} filtered={filtered} onClearFilters={() => setFilters(NO_CALL_FILTERS)} />
          ) : fui ? (
            // FUI: the project board's lane row, without lane hints.
            <div
              className="bb-boardrow -mx-4 flex snap-x snap-mandatory scroll-px-4 items-start gap-3 overflow-x-auto overflow-y-hidden px-4 pb-3 sm:-mx-6 sm:scroll-px-6 sm:px-6 md:-mx-8 md:snap-none md:px-8"
              role="region"
              aria-label="Fund tracker board"
              {...laneReorder.rowProps}
            >
              {laneReorder.withGap(
                laneOrder.map((stage, i) => ({
                  id: stage,
                  node: (
                    <KanbanLane
                      key={stage}
                      className="max-w-[calc(100vw-48px)] snap-start"
                      {...laneReorder.laneProps(stage)}
                      lane={{ id: stage, name: FUND_STAGE_LABEL[stage], meta: laneTotal(lanes[stage]) }}
                      cards={lanes[stage].map(toCard)}
                      lanes={laneRefs}
                      onMove={(cardId, toLane, index) => void move(cardId, toLane, index)}
                      onOpenCard={openCard}
                      loading={board.status === "loading"}
                      actions={laneActions(i)}
                      onAction={onLaneAction}
                    />
                  ),
                })),
              )}
            </div>
          ) : (
            <div className="bb-fundboard flex items-start gap-3 overflow-x-auto pb-2" aria-label="Fund tracker board" {...laneReorder.rowProps}>
              {laneReorder.withGap(
                laneOrder.map((stage, i) => ({
                  id: stage,
                  node: (
                    // data-lane-id: the row finds its lanes by it when working out where a dragged lane lands.
                    <div key={stage} data-lane-id={stage} className="flex w-[272px] flex-none flex-col gap-2">
                      <KanbanLane
                        {...laneReorder.laneProps(stage)}
                        lane={{ id: stage, name: FUND_STAGE_LABEL[stage], meta: laneTotal(lanes[stage]) }}
                        cards={lanes[stage].map(toCard)}
                        lanes={laneRefs}
                        onMove={(cardId, toLane, index) => void move(cardId, toLane, index)}
                        onOpenCard={openCard}
                        loading={board.status === "loading"}
                        actions={laneActions(i)}
                        onAction={onLaneAction}
                      />
                      {stage === "found" ? null : <p className="bb-muted bb-fundhint type-meta m-0 px-1">{FUND_STAGE_HINT[stage]}</p>}
                    </div>
                  ),
                })),
              )}
            </div>
          )}
        </div>
      )}
      </div>

      <OpportunitySheet
        id={openId}
        title={cards.find((c) => c.id === openId)?.title}
        version={sheetVersion}
        onClose={() => openCard(null)}
        onEdit={setEditing}
        onArchive={(card) => void archive(card)}
      />
      <OpportunityFormModal
        open={editing !== null}
        card={editing === "new" ? null : editing}
        onClose={() => setEditing(null)}
        onSaved={(saved, mode) => {
          setEditing(null);
          replace(saved);
          setSheetVersion((v) => v + 1);
          toast({ tone: "success", title: mode === "added" ? `${saved.title} added to Found` : "Call saved" });
        }}
        onArchive={(card) => void archive(card)}
      />
      <ApproveModal
        card={approving}
        onClose={() => setApproving(null)}
        onApproved={(card) => {
          setApproving(null);
          replace(card);
          toast({
            tone: "success",
            icon: CircleCheck,
            title: `${card.fund?.name ?? card.title} opened in Finance`,
            description: "Add the PI, RAs and award ID with Edit details.",
            action: card.fund ? { label: "Open fund", onClick: () => router.push(routes.fund(card.fund?.id ?? "")) } : undefined,
          });
        }}
      />
      <RejectModal
        card={rejecting}
        onClose={() => setRejecting(null)}
        onRejected={(card) => {
          setRejecting(null);
          replace(card);
          toast({ tone: "info", icon: CircleX, title: `${card.title} moved to Rejected` });
        }}
      />
    </>
  );
}
