"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Archive, ChevronLeft, ChevronRight, CircleCheck, CircleX, Columns3, List, Plus, Undo2, UserCog } from "lucide-react";
import type { FundOpportunity, Person, PersonRef } from "@big-brain/types";
import { dhakaDayKey, FUND_STAGE_HINT, FUND_STAGE_LABEL, FUND_STAGES } from "@big-brain/shared";
import { Button, EmptyState, type KanbanCardData, KanbanLane, type KanbanLaneAction, type KanbanLaneRef, Note, SegmentedControl, useLaneReorder, useToast } from "@big-brain/ui";
import { api } from "@/shared/api/client";
import { useResource } from "@/shared/data/use-resource";
import { routes } from "@/shared/nav/routes";
import { useEntityFilter } from "@/shell/entity-filter";
import { PageHeader, usePageTitle } from "@/shell/page-header";
import { NoAccess, PageError } from "@/shell/states";
import { canUseFundTracker } from "@/shared/nav/routes";
import { useViewer } from "@/shared/session/viewer";
import { AccessDialog } from "../components/access-dialog";
import { ArchivedCalls } from "../components/archived-calls";
import { ApproveModal, RejectModal } from "../components/decision-modals";
import { OpportunityFormModal } from "../components/opportunity-form-modal";
import { OpportunitySheet } from "../components/opportunity-sheet";
import { TrackerList, type CallEdit } from "../components/tracker-list";
import { boardCard, filterCalls, NO_CALL_FILTERS, TrackerFilters, TrackerStats, type CallFilters } from "../components/tracker-views";
import { byLane, laneTotal, opportunityDraft, opportunityInput, summarize, type OpportunityDraft } from "../lib/tracker-view";
import { useAppearance } from "@/shared/theme/theme-provider";
import { useQueryParams } from "@/shared/nav/use-query-params";

/** Calls each board lane shows first, and how many more each Load more adds. */
const FIRST_PER_LANE = 5;
const MORE_PER_LANE = 10;

/**
 * Fund tracker: funding calls from Found to Approved (opens a fund in Finance) or Rejected. Superadmins, and the
 * people a Superadmin gives it to with Access; approving stays with Superadmins.
 */
export default function FundTrackerPage() {
  const { viewer } = useViewer();
  return canUseFundTracker(viewer) ? <Tracker /> : <TrackerNoAccess />;
}

function TrackerNoAccess() {
  usePageTitle("Fund tracker");
  return <NoAccess>The Fund tracker is for Superadmins and the people they give it to. Ask a Superadmin if you need it.</NoAccess>;
}

type View = "board" | "list";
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
    // "table" is the view this replaced: people who chose it get the list.
    const saved = globalThis.localStorage?.getItem(VIEW_KEY);
    return saved === "list" || saved === "table" ? "list" : "board";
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
  // Superadmins approve calls and choose who else uses the tracker.
  const superadmin = useViewer().can("superadmin");
  const [accessOpen, setAccessOpen] = useState(false);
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
  // Filters narrow the board and the table; the KPI cards always count every call.
  const shown = useMemo(() => filterCalls(cards, filters), [cards, filters]);
  const filtering = JSON.stringify(filters) !== JSON.stringify(NO_CALL_FILTERS);

  // Archived: a third view, not kept (the tracker opens on Board or List). Reloads when a call is archived or restored.
  const [showArchived, setShowArchived] = useState(false);
  const [archivedVersion, setArchivedVersion] = useState(0);
  const archived = useResource(
    () => (showArchived ? api.fundTracker.list({ entity, archived: true }) : Promise.resolve<FundOpportunity[]>([])),
    [entity, showArchived, archivedVersion],
    { keepOnReload: true },
  );
  const pickView = (next: View | "archived") => {
    setShowArchived(next === "archived");
    if (next !== "archived") changeView(next);
  };
  const restore = async (call: FundOpportunity) => {
    try {
      const back = await api.fundTracker.restore(call.id);
      replace(back);
      setArchivedVersion((v) => v + 1);
      toast({ tone: "success", title: `${call.title} restored`, description: `Back in ${FUND_STAGE_LABEL[back.stage]}.` });
    } catch (error) {
      toast({ tone: "danger", title: "Not restored", description: error instanceof Error ? error.message : "Try again in a moment." });
    }
  };
  const lanes = byLane(shown);
  // Each lane shows its first 5 calls; Load more adds 10. Every call is already loaded (the KPI cards count them all),
  // so this only keeps long lanes short.
  const [laneLimit, setLaneLimit] = useState<Partial<Record<FundStage, number>>>({});
  const laneCards = (stage: FundStage) => lanes[stage].slice(0, laneLimit[stage] ?? FIRST_PER_LANE);
  const laneProps = (stage: FundStage) => ({
    cards: laneCards(stage).map(toCard),
    total: lanes[stage].length,
    onLoadMore: () => setLaneLimit((l) => ({ ...l, [stage]: (l[stage] ?? FIRST_PER_LANE) + MORE_PER_LANE })),
  });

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

  // The list's owner and team pickers offer active people, as the call form does.
  const people = useResource(() => (view === "list" ? api.people.list().then((list) => list.filter((p) => p.status === "active")) : Promise.resolve<Person[]>([])), [view]);
  /** Edits in flight per call, so an older answer does not undo a newer change made in the list. */
  const pendingEdits = useRef(new Map<string, number>());

  /** An owner, team or deadline change from the list. Optimistic; on error the call goes back and says so. */
  const editCall = async (card: FundOpportunity, edit: CallEdit) => {
    const draft: OpportunityDraft = { ...opportunityDraft(card, ""), ...edit };
    const input = opportunityInput(draft);
    const known = people.status === "ready" ? people.data : [];
    const personRef = (id: string): PersonRef | null => {
      const p = known.find((x) => x.id === id) ?? [card.owner, ...card.assignees].find((x) => x?.id === id);
      return p ? { id: p.id, name: p.name, role: p.role, avatarUrl: p.avatarUrl } : null;
    };
    replace({
      ...card,
      closesOn: input.closesOn ?? null,
      owner: input.ownerId ? personRef(input.ownerId) : null,
      assignees: (input.assigneeIds ?? []).flatMap((id) => personRef(id) ?? []),
    });
    const counts = pendingEdits.current;
    counts.set(card.id, (counts.get(card.id) ?? 0) + 1);
    try {
      const saved = await api.fundTracker.update(card.id, input);
      const left = (counts.get(card.id) ?? 1) - 1;
      counts.set(card.id, left);
      if (left === 0) replace(saved);
    } catch (error) {
      counts.set(card.id, (counts.get(card.id) ?? 1) - 1);
      replace(card);
      toast({ tone: "danger", title: `${card.title} not saved`, description: error instanceof Error ? error.message : "Try again in a moment." });
    }
  };

  const move = async (cardId: string, toLane: string, index: number) => {
    const card = cards.find((c) => c.id === cardId);
    if (!card || (card.stage === toLane && toLane !== "found" && toLane !== "applying" && toLane !== "applied")) return;
    if (card.stage === "approved") {
      toast({ tone: "info", title: "This call is approved", description: "Its fund is open in Finance. Close the fund there instead." });
      return;
    }
    if (toLane === "approved") {
      if (superadmin) return setApproving(card);
      toast({ tone: "info", title: "A Superadmin approves calls", description: "Approving opens a fund in Finance. Move it to Applied and let a Superadmin know." });
      return;
    }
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
      setArchivedVersion((v) => v + 1);
      toast({
        tone: "info",
        icon: Undo2,
        title: `${card.title} archived`,
        onUndo: () => void api.fundTracker.restore(card.id).then((back) => {
          replace(back);
          setArchivedVersion((v) => v + 1);
        }, () => toast({ tone: "danger", title: "Could not bring it back", description: "Reload the page and try again." })),
      });
    } catch (error) {
      toast({ tone: "danger", title: "Not archived", description: error instanceof Error ? error.message : "Try again in a moment." });
    }
  };

  // Laid out like a project board card. Standard drops the reference ("Grant · Lab"): its cover band already shows
  // the type and entity as labels.
  const toCard = (c: FundOpportunity): KanbanCardData => (fui ? boardCard(c) : { ...boardCard(c), ref: undefined });

  return (
    <>
      <PageHeader
        title="Fund tracker"
        breadcrumbs={[{ label: "Finance", href: routes.finance }]}
        description="Funding calls from found to approved. Approving a call opens it as a fund in Finance."
        actions={
          <>
            {superadmin ? (
              <Button icon={UserCog} onClick={() => setAccessOpen(true)}>
                Access
              </Button>
            ) : null}
            <Button variant="solid" icon={Plus} onClick={() => setEditing("new")}>
              Add call
            </Button>
          </>
        }
      />
      <AccessDialog
        open={accessOpen}
        onClose={() => setAccessOpen(false)}
        onSaved={(next) =>
          toast({
            tone: "success",
            title: next.people.length ? `${next.people.length} ${next.people.length === 1 ? "person has" : "people have"} access` : "Only Superadmins have access",
          })
        }
      />
      {board.status === "error" ? (
        <PageError error={board.error} onRetry={board.reload} title="Could not load the Fund tracker" />
      ) : (
        <div className="flex flex-col gap-4">
          {/* KPI cards, as on the Dashboard and Finance. */}
          <TrackerStats cards={cards} summary={summary} loading={board.status === "loading"} today={today} />
          <TrackerFilters
            cards={cards}
            filters={filters}
            onChange={setFilters}
            shown={shown.length}
            view={
              <SegmentedControl<View | "archived">
                label="View"
                value={showArchived ? "archived" : view}
                onValueChange={pickView}
                options={[
                  { value: "board", label: "Board", icon: Columns3 },
                  { value: "list", label: "List", icon: List },
                  { value: "archived", label: "Archived", icon: Archive },
                ]}
              />
            }
          />
          {showArchived ? (
            <ArchivedCalls calls={archived} filter={(calls) => filterCalls(calls, filters)} filtering={filtering} onRestore={restore} />
          ) : board.status === "ready" && cards.length === 0 ? (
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
          ) : view === "list" ? (
            <TrackerList
              lanes={lanes}
              order={laneOrder}
              loading={board.status === "loading"}
              today={today}
              people={people.status === "ready" ? people.data : []}
              onOpen={openCard}
              onEdit={(card, edit) => void editCall(card, edit)}
              onMove={(card, stage) => void move(card.id, stage, lanes[stage].filter((c) => c.id !== card.id).length)}
            />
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
                      {...laneProps(stage)}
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
            <div className="flex snap-x snap-mandatory items-start gap-3 overflow-x-auto pb-2 md:snap-none" aria-label="Fund tracker board" {...laneReorder.rowProps}>
              {laneReorder.withGap(
                laneOrder.map((stage, i) => ({
                  id: stage,
                  node: (
                    // data-lane-id: the row finds its lanes by it when working out where a dragged lane lands.
                    <div key={stage} data-lane-id={stage} className="flex w-[272px] flex-none snap-start flex-col gap-2 max-sm:w-[calc(100vw-56px)]">
                      <KanbanLane
                        {...laneReorder.laneProps(stage)}
                        lane={{ id: stage, name: FUND_STAGE_LABEL[stage], meta: laneTotal(lanes[stage]) }}
                        {...laneProps(stage)}
                        lanes={laneRefs}
                        onMove={(cardId, toLane, index) => void move(cardId, toLane, index)}
                        onOpenCard={openCard}
                        loading={board.status === "loading"}
                        actions={laneActions(i)}
                        onAction={onLaneAction}
                      />
                      {stage === "found" ? null : <Note className="mx-1">{FUND_STAGE_HINT[stage]}</Note>}
                    </div>
                  ),
                })),
              )}
            </div>
          )}
        </div>
      )}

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
