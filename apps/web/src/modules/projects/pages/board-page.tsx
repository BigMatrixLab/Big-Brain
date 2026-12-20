"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Archive, ChevronLeft, ChevronRight, Columns3, List, ListChecks, Pencil } from "lucide-react";
import { ApiError } from "@big-brain/api-client";
import type { Board, CardDetail, CardSummary, CardUpdateInput } from "@big-brain/types";
import { Alert, KanbanLane, LoadingRegion, SegmentedControl, Skeleton, useLaneReorder, useToast, type KanbanLaneAction } from "@big-brain/ui";
import { api } from "@/shared/api/client";
import { useResource } from "@/shared/data/use-resource";
import { useLeaveWarnings } from "@/shared/leave/use-leave-warnings";
import { routes } from "@/shared/nav/routes";
import { useViewer } from "@/shared/session/viewer";
import { PageHeader } from "@/shell/page-header";
import { PageError } from "@/shell/states";
import { useStoredValue } from "@/shell/storage";
import { AddLane, BoardFilterBar, LaneDialog, type LaneDialogMode } from "../components/board-parts";
import { BoardList } from "../components/board-list";
import { useCopyCardPrompt } from "../components/copy-card-prompt";
import { ProjectHeader } from "../components/project-hero";
import { CardSheet } from "../components/card-sheet";
import { CardFormModal } from "../components/card-form-modal";
import { ArchivedCards } from "../components/archived-cards";
import {
  NO_FILTERS,
  hasFilters,
  laneRefs,
  matchesFilters,
  moveCardLocal,
  parseDueFilter,
  toFullIndex,
  toKanbanCard,
  type BoardFilters,
  type DueFilter,
} from "../lib/board";
import { bumpTotal, hasUnloaded, laneRemaining, laneTotal, mergePage, MORE_PER_LANE, PER_LANE, shiftTotals } from "../lib/lane-paging";

const CRUMBS = [{ label: "Projects", href: routes.projects }];

/** Board (lanes side by side) or List (a group per lane); the choice is kept in this browser. */
type BoardLayout = "board" | "list";
const LAYOUT_KEY = "bb.projects.board.view";
const parseLayout = (raw: string | null): BoardLayout => (raw === "list" ? "list" : "board");
/** The view switch: Board, List, or the board's archived cards (not kept: the board opens on Board or List). */
type BoardView = BoardLayout | "archived";


/** HANDOFF page 10: `/projects/board/?id=<project>&board=<board>&card=<ref>`. */
export default function BoardPage() {
  const params = useSearchParams();
  const projectId = params.get("id") ?? "";
  const boardParam = params.get("board");
  const cardParam = params.get("card");
  const filterParam = params.get("filter");

  const board = useResource(async () => {
    const boardId = boardParam ?? (await api.projects.get(projectId)).boards[0]?.id;
    if (!boardId) throw new ApiError("not_found", "This project has no board yet.", 404);
    return api.projects.board(boardId, PER_LANE);
  }, [projectId, boardParam]);

  if (board.status === "loading") return <BoardSkeleton />;
  if (board.status === "error") {
    return (
      <>
        <PageHeader title="Tasks" breadcrumbs={CRUMBS} />
        <PageError error={board.error} onRetry={board.reload} title="Could not load the board" />
      </>
    );
  }
  return (
    <BoardView
      board={board.data}
      setBoard={board.setData}
      cardParam={cardParam}
      boardParam={boardParam}
      filterParam={filterParam}
    />
  );
}

function BoardSkeleton() {
  return (
    <>
      <PageHeader title="Tasks" breadcrumbs={CRUMBS} compact />
      <LoadingRegion label="Loading the board" className="flex flex-col gap-3">
        <div className="flex gap-2">
          <Skeleton shape="block" width={240} height={36} />
          <Skeleton shape="block" width={110} height={36} />
          <Skeleton shape="block" width={90} height={36} />
        </div>
        <div className="flex gap-3 overflow-hidden">
          {["To do", "In progress", "Review", "Done"].map((name) => (
            <KanbanLane key={name} lane={{ id: name, name }} cards={[]} loading />
          ))}
        </div>
      </LoadingRegion>
    </>
  );
}

function BoardView({
  board,
  setBoard,
  cardParam,
  boardParam,
  filterParam,
}: {
  board: Board;
  setBoard: (update: Board | ((b: Board) => Board)) => void;
  cardParam: string | null;
  boardParam: string | null;
  filterParam: string | null;
}) {
  const router = useRouter();
  const { toast } = useToast();
  const { viewer } = useViewer();
  const { copyPrompt, dialog: copyDialog } = useCopyCardPrompt(board);
  const [filters, setFilters] = useState<BoardFilters>(() => ({ ...NO_FILTERS, due: parseDueFilter(filterParam) }));
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});
  const [laneDialog, setLaneDialog] = useState<{ laneId: string; mode: LaneDialogMode } | null>(null);
  /** The card form: a new card in `laneId`, or `card` to edit. Null while closed. */
  const [cardForm, setCardForm] = useState<{ card: CardDetail | null; laneId?: string } | null>(null);
  /** The card the form last saved, so the open sheet shows it at once. */
  const [savedCard, setSavedCard] = useState<CardDetail | null>(null);
  const [layout, setLayout] = useStoredValue<BoardLayout>(LAYOUT_KEY, parseLayout, "board");
  const [showArchived, setShowArchived] = useState(false);
  /** Bumped when a card is archived or restored, so the Archived view loads again. */
  const [archivedVersion, setArchivedVersion] = useState(0);
  const archived = useResource(
    () => (showArchived ? api.projects.archivedCards(board.id) : Promise.resolve<CardSummary[]>([])),
    [board.id, showArchived, archivedVersion],
    { keepOnReload: true },
  );
  const changeView = (next: BoardView) => {
    setShowArchived(next === "archived");
    if (next !== "archived") setLayout(next);
  };
  const latest = useRef(board);
  latest.current = board;
  /** Saves in flight per card, so an older answer does not undo a newer change made in the list. */
  const pending = useRef(new Map<string, number>());

  const project = board.project;
  const fullProject = useResource(() => api.projects.get(project.id), [project.id]);
  const canEdit = project.permissions.canEdit;
  // The list's assignee picker leaves out deactivated members, as the card sheet does.
  const leave = useLeaveWarnings({
    people: [],
    day: null,
    alsoCheck: project.members.map((m) => m.person.id),
    enabled: canEdit && layout === "list",
  });
  const filtering = hasFilters(filters);
  const allTotal = board.lanes.reduce((n, l) => n + laneTotal(board, l.id), 0);
  const visible = useMemo(() => board.cards.filter((c) => matchesFilters(c, filters)), [board.cards, filters]);
  const refs = laneRefs(board.lanes, visible);
  const selected = cardParam
    ? board.cards.find((c) => c.id === cardParam || c.ref.toLowerCase() === cardParam.toLowerCase())
    : undefined;

  /** The next page of one lane, from the cards already loaded. Rejects (so the lane shows Retry) when it fails. */
  const loadMore = async (laneId: string) => {
    const offset = latest.current.cards.filter((c) => c.laneId === laneId).length;
    const page = await api.projects.laneCards(laneId, offset, MORE_PER_LANE);
    setBoard((b) => mergePage(b, laneId, page));
  };

  // Filters and search look at every card, so they need them all: fetch the rest once.
  const loadingAll = useRef(false);
  useEffect(() => {
    if (!filtering || loadingAll.current || !hasUnloaded(latest.current)) return;
    loadingAll.current = true;
    api.projects
      .board(latest.current.id)
      .then((all) => setBoard((b) => ({ ...b, cards: all.cards, laneTotals: all.laneTotals })))
      .catch(() => toast({ tone: "danger", title: "Could not load every card", description: "Filters may miss cards that are not loaded yet." }))
      .finally(() => {
        loadingAll.current = false;
      });
  }, [filtering, board.cards.length, setBoard, toast]);

  const boardUrl = useCallback(
    (card?: string, due: DueFilter = filters.due) => {
      const base = routes.board(project.id, card);
      const withBoard = boardParam ? `${base}&board=${encodeURIComponent(boardParam)}` : base;
      // The due filter lives in the address (`?filter=overdue`), so a link or a reload keeps it.
      return due === "any" ? withBoard : `${withBoard}&filter=${due}`;
    },
    [project.id, boardParam, filters.due],
  );
  const changeFilters = (next: BoardFilters) => {
    setFilters(next);
    if (next.due !== filters.due) router.replace(boardUrl(selected?.ref, next.due), { scroll: false });
  };

  const openCard = (cardId: string) => {
    const card = board.cards.find((c) => c.id === cardId);
    router.replace(boardUrl(card?.ref ?? cardId), { scroll: false });
  };
  const closeCard = () => router.replace(boardUrl(), { scroll: false });

  const replaceCard = (next: CardSummary) =>
    setBoard((b) => ({ ...b, cards: b.cards.map((c) => (c.id === next.id ? { ...c, ...summaryOf(next) } : c)) }));

  /** Optimistic: the board changes at once; on error it goes back and says so. */
  const moveCard = async (cardId: string, laneId: string, index: number): Promise<boolean> => {
    const before = latest.current;
    const fromLane = before.cards.find((c) => c.id === cardId)?.laneId;
    setBoard((b) => ({
      ...b,
      cards: moveCardLocal(b.cards, b.lanes, cardId, laneId, index),
      laneTotals: fromLane ? shiftTotals(b.laneTotals, fromLane, laneId) : b.laneTotals,
    }));
    try {
      await api.projects.moveCard(cardId, { laneId, index });
      return true;
    } catch (err) {
      setBoard(before);
      toast({
        tone: "danger",
        title: "Card not moved",
        description: err instanceof Error ? `${err.message} It is back where it was.` : "It is back where it was.",
      });
      return false;
    }
  };

  /** A change from the list (assignees, priority, due date). Optimistic, like moves; on error the card goes back. */
  const saveCard = async (card: CardSummary, input: CardUpdateInput) => {
    const before = latest.current.cards.find((c) => c.id === card.id);
    setBoard((b) => ({ ...b, cards: b.cards.map((c) => (c.id === card.id ? patchCard(c, input, b) : c)) }));
    pending.current.set(card.id, (pending.current.get(card.id) ?? 0) + 1);
    try {
      const next = await api.projects.updateCard(card.id, input);
      const left = (pending.current.get(card.id) ?? 1) - 1;
      pending.current.set(card.id, left);
      if (left === 0 && latest.current.cards.some((c) => c.id === next.id)) replaceCard(next);
    } catch (err) {
      pending.current.set(card.id, (pending.current.get(card.id) ?? 1) - 1);
      if (before) setBoard((b) => ({ ...b, cards: b.cards.map((c) => (c.id === card.id ? before : c)) }));
      toast({ tone: "danger", title: `${card.ref} not saved`, description: err instanceof Error ? err.message : "Try again in a moment." });
    }
  };

  const moveFromList = async (card: CardSummary, laneId: string) => {
    const lane = board.lanes.find((l) => l.id === laneId);
    const moved = await moveCard(card.id, laneId, board.cards.filter((c) => c.laneId === laneId && c.id !== card.id).length);
    if (moved && lane) toast({ title: `Moved ${card.ref} to ${lane.name}` });
  };

  const onMove = (cardId: string, laneId: string, visibleIndex: number) => {
    const index = filtering
      ? toFullIndex(
          board.cards.filter((c) => c.laneId === laneId),
          visible.filter((c) => c.laneId === laneId),
          visibleIndex,
          cardId,
        )
      : visibleIndex;
    void moveCard(cardId, laneId, index);
  };

  const startAdding = (laneId?: string) => setCardForm({ card: null, laneId });

  /** A card the form just added: on the board (unless its lane still has cards to load), and a toast to open it. */
  const insertCard = (card: CardSummary, problem?: string) => {
    const laneId = card.laneId;
    // A lane with cards still to load keeps the new card (the last in the lane) out of view until they load, so the order stays right.
    const hidden = laneRemaining(latest.current, laneId) > 0;
    setBoard((b) => ({ ...b, cards: hidden ? b.cards : [...b.cards, card], laneTotals: bumpTotal(b.laneTotals, laneId, 1) }));
    const open = { label: "Open card", onClick: () => openCard(card.id) };
    if (problem) {
      toast({ tone: "attention", title: `Added ${card.ref}, but not every detail was saved`, description: `${problem} Open the card to add them.`, action: open });
    } else if (hidden) {
      toast({ tone: "success", title: `Added ${card.ref}`, description: "It is at the end of the lane. Load more cards to see it.", action: open });
    } else if (filtering && !matchesFilters(card, filters)) {
      toast({ tone: "success", title: `Added ${card.ref}`, description: "Your filters hide it. Clear them to see the card.", action: open });
    } else {
      toast({ tone: "success", title: `Added ${card.ref}`, description: card.title, action: open });
    }
  };

  const archiveCard = async (card: CardSummary) => {
    const before = latest.current;
    closeCard();
    setBoard((b) => ({ ...b, cards: b.cards.filter((c) => c.id !== card.id), laneTotals: bumpTotal(b.laneTotals, card.laneId, -1) }));
    try {
      await api.projects.archiveCard(card.id);
      setArchivedVersion((v) => v + 1);
      toast({
        title: "Card archived",
        description: `${card.ref} ${card.title}`,
        onUndo: () => void restoreCard(card),
      });
    } catch (err) {
      setBoard(before);
      toast({ tone: "danger", title: "Card not archived", description: err instanceof Error ? err.message : undefined });
    }
  };

  const restoreCard = async (card: CardSummary) => {
    try {
      await api.projects.restoreCard(card.id);
      setArchivedVersion((v) => v + 1);
      const fresh = await api.projects.board(board.id, PER_LANE);
      setBoard(fresh);
      toast({ title: "Card restored", description: `${card.ref} is back on the board.` });
    } catch (err) {
      toast({ tone: "danger", title: "Card not restored", description: err instanceof Error ? err.message : undefined });
    }
  };

  const addLane = async (name: string) => {
    const lane = await api.projects.addLane(board.id, name);
    const fresh = await api.projects.board(board.id, PER_LANE);
    setBoard(fresh);
    toast({ title: `Added the lane ${lane.name}` });
  };

  const laneActions = (index: number): KanbanLaneAction[] =>
    canEdit
      ? [
          { id: "rename", label: "Rename lane", icon: Pencil },
          { id: "limit", label: "Set card limit", icon: ListChecks },
          { id: "left", label: "Move lane left", icon: ChevronLeft, separatorBefore: true, disabled: index === 0 },
          { id: "right", label: "Move lane right", icon: ChevronRight, disabled: index === board.lanes.length - 1 },
        ]
      : [];

  const onLaneAction = (laneId: string, actionId: string) => {
    if (actionId === "rename" || actionId === "limit") {
      setLaneDialog({ laneId, mode: actionId });
      return;
    }
    const index = board.lanes.findIndex((l) => l.id === laneId);
    moveLaneTo(laneId, actionId === "left" ? index - 1 : index + 1);
  };

  // ---------- Dragging a lane by its header (see useLaneReorder) ----------
  const laneReorder = useLaneReorder({
    laneIds: board.lanes.map((l) => l.id),
    enabled: canEdit,
    onReorder: (laneId, to) => {
      const moved = latest.current.lanes.find((l) => l.id === laneId);
      moveLaneTo(laneId, to);
      if (moved) toast({ title: `Moved the lane ${moved.name}`, description: `Now lane ${to + 1} of ${latest.current.lanes.length}.` });
    },
  });

  const moveLaneTo = (laneId: string, to: number) => {
    const index = latest.current.lanes.findIndex((l) => l.id === laneId);
    if (index < 0 || to < 0 || to >= latest.current.lanes.length || to === index) return;
    const before = latest.current;
    setBoard((b) => {
      const lanes = [...b.lanes];
      const [lane] = lanes.splice(index, 1);
      if (lane) lanes.splice(to, 0, lane);
      return { ...b, lanes };
    });
    api.projects.moveLane(laneId, to).catch((err: unknown) => {
      setBoard(before);
      toast({ tone: "danger", title: "Lane not moved", description: err instanceof Error ? err.message : undefined });
    });
  };

  const dialogLane = laneDialog ? board.lanes.find((l) => l.id === laneDialog.laneId) : undefined;

  return (
    <>
      {/* The same header as the project's other sections. The board's own record has only part of the project, so load the rest. */}
      {fullProject.status === "ready" ? (
        <ProjectHeader project={fullProject.data} current="board" />
      ) : (
        <PageHeader title={project.name} navTitle="Tasks" breadcrumbs={[...CRUMBS, { label: project.name, href: routes.project(project.id) }]} />
      )}
      <div className="flex flex-col gap-3">
        <BoardFilterBar
          board={board}
          filters={filters}
          onChange={changeFilters}
          viewerId={viewer.id}
          shown={visible.length}
          total={allTotal}
          actions={
            <>
              <SegmentedControl<BoardView>
                label="View"
                size="sm"
                value={showArchived ? "archived" : layout}
                onValueChange={changeView}
                options={[
                  { value: "board", label: "Board", icon: Columns3 },
                  { value: "list", label: "List", icon: List },
                  { value: "archived", label: "Archived", icon: Archive },
                ]}
              />
              {canEdit ? <AddLane onAdd={addLane} /> : null}
            </>
          }
        />
        {project.status === "archived" ? (
          <Alert tone="attention" icon={Archive} title="This project is archived">
            Its board is read-only. Nothing in it was deleted.
          </Alert>
        ) : null}

        {showArchived ? (
          <ArchivedCards
            board={board}
            cards={archived}
            matches={(card) => matchesFilters(card, filters)}
            filtering={filtering}
            canEdit={canEdit}
            onOpen={openCard}
            onRestore={restoreCard}
          />
        ) : layout === "list" ? (
          <BoardList
            board={board}
            cards={visible}
            totals={filtering ? undefined : board.laneTotals}
            onLoadMore={filtering ? undefined : loadMore}
            canEdit={canEdit}
            selectedId={selected?.id}
            hiddenIds={leave.inactiveIds}
            onOpen={openCard}
            onCopyPrompt={(cardId) => void copyPrompt(cardId)}
            onSave={(card, input) => void saveCard(card, input)}
            onMove={(card, laneId) => void moveFromList(card, laneId)}
            onAddCard={(laneId) => startAdding(laneId)}
          />
        ) : (
          <div
            className="bb-boardrow -mx-4 flex snap-x snap-mandatory scroll-px-4 items-start gap-3 overflow-x-auto overflow-y-hidden px-4 pb-3 sm:-mx-6 sm:scroll-px-6 sm:px-6 md:-mx-8 md:snap-none md:px-8"
            role="region"
            aria-label={`${project.name} lanes`}
            {...laneReorder.rowProps}
          >
            {laneReorder.withGap(
              board.lanes.map((lane, i) => ({
                id: lane.id,
                node: (
                  <KanbanLane
                    key={lane.id}
                    className="max-w-[calc(100vw-48px)] snap-start"
                    {...laneReorder.laneProps(lane.id)}
                    lane={lane}
                    cards={visible.filter((c) => c.laneId === lane.id).map(toKanbanCard)}
                    total={filtering ? undefined : laneTotal(board, lane.id)}
                    onLoadMore={filtering ? undefined : () => loadMore(lane.id)}
                    lanes={refs}
                    onMove={canEdit ? onMove : undefined}
                    onOpenCard={openCard}
                    onCopyPrompt={(cardId) => void copyPrompt(cardId)}
                    selectedCardId={selected?.id}
                    onAddCardClick={canEdit ? startAdding : undefined}
                    collapsed={collapsed[lane.id]}
                    onCollapsedChange={(value) => setCollapsed((c) => ({ ...c, [lane.id]: value }))}
                    actions={laneActions(i)}
                    onAction={onLaneAction}
                  />
                ),
              })),
            )}
          </div>
        )}
      </div>

      {cardParam ? (
        <CardSheet
          key={cardParam}
          cardKey={cardParam}
          board={board}
          onClose={closeCard}
          onCardChange={(card) => {
            if (card.archivedAt) return;
            if (latest.current.cards.some((c) => c.id === card.id)) replaceCard(card);
          }}
          onEdit={(card) => setCardForm({ card })}
          latest={savedCard}
          onArchive={(card) => void archiveCard(card)}
          onRestore={async (card) => {
            await restoreCard(card);
          }}
        />
      ) : null}

      <CardFormModal
        open={cardForm !== null}
        board={board}
        card={cardForm?.card ?? null}
        laneId={cardForm?.laneId}
        onClose={() => setCardForm(null)}
        onMove={(cardId, laneId) => moveCard(cardId, laneId, latest.current.cards.filter((c) => c.laneId === laneId && c.id !== cardId).length)}
        onSaved={(saved, mode, problem) => {
          setCardForm(null);
          if (mode === "added") {
            insertCard(summaryOf(saved), problem);
            return;
          }
          if (latest.current.cards.some((c) => c.id === saved.id)) replaceCard(saved);
          if ("description" in saved) setSavedCard(saved);
          toast({ tone: "success", title: `Saved ${saved.ref}` });
        }}
        onArchive={(card) => {
          setCardForm(null);
          void archiveCard(card);
        }}
      />

      {laneDialog && dialogLane ? (
        <LaneDialog
          lane={dialogLane}
          mode={laneDialog.mode}
          onClose={() => setLaneDialog(null)}
          onSave={async (input) => {
            const lane = await api.projects.updateLane(dialogLane.id, input);
            setBoard((b) => ({ ...b, lanes: b.lanes.map((l) => (l.id === lane.id ? lane : l)) }));
            toast({ title: input.name !== undefined ? `Renamed to ${lane.name}` : lane.wipLimit === null ? "Card limit removed" : `Limit set to ${lane.wipLimit} cards` });
          }}
        />
      ) : null}
      {copyDialog}
    </>
  );
}

/** The card as it will be once `input` saves, for the list's optimistic edits. */
function patchCard(card: CardSummary, input: CardUpdateInput, board: Board): CardSummary {
  const next = { ...card };
  if (input.assigneeIds) {
    next.assignees = input.assigneeIds.flatMap((id) => {
      const person = board.project.members.find((m) => m.person.id === id)?.person ?? card.assignees.find((a) => a.id === id);
      return person ? [person] : [];
    });
  }
  if (input.priority) next.priority = input.priority;
  if (input.labelIds) next.labels = input.labelIds.flatMap((id) => board.labels.filter((l) => l.id === id));
  if (input.dueOn !== undefined) next.dueOn = input.dueOn;
  return next;
}

/** The CardSummary fields of a card, so a CardDetail does not bloat the board. */
function summaryOf(card: CardSummary | CardDetail): CardSummary {
  return {
    id: card.id,
    ref: card.ref,
    projectId: card.projectId,
    boardId: card.boardId,
    laneId: card.laneId,
    title: card.title,
    labels: card.labels,
    priority: card.priority,
    assignees: card.assignees,
    startOn: card.startOn,
    dueOn: card.dueOn,
    done: card.done,
    checklist: card.checklist,
    commentCount: card.commentCount,
    attachmentCount: card.attachmentCount,
    watching: card.watching,
    archivedAt: card.archivedAt,
    updatedAt: card.updatedAt,
  };
}
