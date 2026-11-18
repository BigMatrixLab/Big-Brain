"use client";

import { useCallback, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Archive, ChevronLeft, ChevronRight, FolderKanban, ListChecks, Pencil } from "lucide-react";
import { ApiError } from "@big-brain/api-client";
import type { Board, CardDetail, CardSummary } from "@big-brain/types";
import { Alert, KanbanLane, LoadingRegion, Skeleton, useToast, type KanbanLaneAction } from "@big-brain/ui";
import { api } from "@/shared/api/client";
import { useResource } from "@/shared/data/use-resource";
import { routes } from "@/shared/nav/routes";
import { useViewer } from "@/shared/session/viewer";
import { PageHeader } from "@/shell/page-header";
import { PageError } from "@/shell/states";
import { AddLane, BoardFilterBar, LaneDialog, type LaneDialogMode } from "../components/board-parts";
import { CardSheet } from "../components/card-sheet";
import {
  NO_FILTERS,
  hasFilters,
  laneRefs,
  matchesFilters,
  moveCardLocal,
  toFullIndex,
  toKanbanCard,
  type BoardFilters,
} from "../lib/board";

const CRUMBS = [{ label: "Projects", href: routes.projects }];

/**
 * Full height on wide screens: the toolbar is 52px and the page padding 72px.
 * On phones the board grows with its tallest lane and lanes snap one by one.
 */
const BOARD_HEIGHT = "md:h-[calc(100dvh-124px)]";

/** HANDOFF page 10: `/projects/board/?id=<project>&board=<board>&card=<ref>`. */
export default function BoardPage() {
  const params = useSearchParams();
  const projectId = params.get("id") ?? "";
  const boardParam = params.get("board");
  const cardParam = params.get("card");

  const board = useResource(async () => {
    const boardId = boardParam ?? (await api.projects.get(projectId)).boards[0]?.id;
    if (!boardId) throw new ApiError("not_found", "This project has no board yet.", 404);
    return api.projects.board(boardId);
  }, [projectId, boardParam]);

  if (board.status === "loading") return <BoardSkeleton />;
  if (board.status === "error") {
    return (
      <>
        <PageHeader title="Board" breadcrumbs={CRUMBS} />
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
    />
  );
}

function BoardSkeleton() {
  return (
    <>
      <PageHeader title="Board" breadcrumbs={CRUMBS} compact />
      <LoadingRegion label="Loading the board" className={`flex flex-col gap-3 ${BOARD_HEIGHT}`}>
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
}: {
  board: Board;
  setBoard: (update: Board | ((b: Board) => Board)) => void;
  cardParam: string | null;
  boardParam: string | null;
}) {
  const router = useRouter();
  const { toast } = useToast();
  const { viewer } = useViewer();
  const [filters, setFilters] = useState<BoardFilters>(NO_FILTERS);
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});
  const [laneDialog, setLaneDialog] = useState<{ laneId: string; mode: LaneDialogMode } | null>(null);
  const latest = useRef(board);
  latest.current = board;

  const project = board.project;
  const canEdit = project.permissions.canEdit;
  const filtering = hasFilters(filters);
  const visible = useMemo(() => board.cards.filter((c) => matchesFilters(c, filters)), [board.cards, filters]);
  const refs = laneRefs(board.lanes, visible);
  const selected = cardParam
    ? board.cards.find((c) => c.id === cardParam || c.ref.toLowerCase() === cardParam.toLowerCase())
    : undefined;

  const boardUrl = useCallback(
    (card?: string) => {
      const base = routes.board(project.id, card);
      return boardParam ? `${base}&board=${encodeURIComponent(boardParam)}` : base;
    },
    [project.id, boardParam],
  );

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
    setBoard((b) => ({ ...b, cards: moveCardLocal(b.cards, b.lanes, cardId, laneId, index) }));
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

  const addCard = async (laneId: string, title: string) => {
    const card = await api.projects.createCard(board.id, { laneId, title });
    setBoard((b) => ({ ...b, cards: [...b.cards, card] }));
    if (filtering && !matchesFilters(card, filters)) {
      toast({ title: `Added ${card.ref}`, description: "Your filters hide it. Clear them to see the card." });
    }
  };

  const archiveCard = async (card: CardSummary) => {
    const before = latest.current;
    closeCard();
    setBoard((b) => ({ ...b, cards: b.cards.filter((c) => c.id !== card.id) }));
    try {
      await api.projects.archiveCard(card.id);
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
      const fresh = await api.projects.board(board.id);
      setBoard(fresh);
      toast({ title: "Card restored", description: `${card.ref} is back on the board.` });
    } catch (err) {
      toast({ tone: "danger", title: "Card not restored", description: err instanceof Error ? err.message : undefined });
    }
  };

  const addLane = async (name: string) => {
    const lane = await api.projects.addLane(board.id, name);
    const fresh = await api.projects.board(board.id);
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
    const to = actionId === "left" ? index - 1 : index + 1;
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
      <PageHeader
        title={`${project.name} board`}
        navTitle="Board"
        breadcrumbs={[...CRUMBS, { label: project.name, href: routes.project(project.id) }]}
        compact
        actions={
          <Link href={routes.project(project.id)} className="bb-btn bb-btn--secondary bb-btn--sm">
            <FolderKanban className="bb-ico" aria-hidden />
            Project
          </Link>
        }
      />
      <div className={`flex flex-col gap-3 ${BOARD_HEIGHT}`}>
        <BoardFilterBar
          board={board}
          filters={filters}
          onChange={setFilters}
          viewerId={viewer.id}
          shown={visible.length}
          total={board.cards.length}
        />
        {project.status === "archived" ? (
          <Alert tone="attention" icon={Archive} title="This project is archived">
            Its board is read-only. Nothing in it was deleted.
          </Alert>
        ) : null}

        <div
          className="-mx-4 flex min-h-0 flex-1 snap-x snap-mandatory scroll-px-4 items-start gap-3 overflow-x-auto px-4 pb-3 sm:-mx-6 sm:scroll-px-6 sm:px-6 md:-mx-8 md:snap-none md:px-8"
          role="region"
          aria-label={`${project.name} lanes`}
        >
          {board.lanes.map((lane, i) => (
            <KanbanLane
              key={lane.id}
              className="max-w-[calc(100vw-48px)] snap-start md:max-h-full md:overflow-y-auto [&>div:first-child]:sticky [&>div:first-child]:top-0 pt-0 [&>div:first-child]:pt-3 [&>div:first-child]:z-[2] [&>div:first-child]:bg-surface-raised"
              lane={lane}
              cards={visible.filter((c) => c.laneId === lane.id).map(toKanbanCard)}
              lanes={refs}
              onMove={canEdit ? onMove : undefined}
              onOpenCard={openCard}
              selectedCardId={selected?.id}
              onAddCard={canEdit ? addCard : undefined}
              collapsed={collapsed[lane.id]}
              onCollapsedChange={(value) => setCollapsed((c) => ({ ...c, [lane.id]: value }))}
              actions={laneActions(i)}
              onAction={onLaneAction}
            />
          ))}
          {canEdit ? <AddLane onAdd={addLane} /> : null}
        </div>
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
          onMove={(cardId, laneId) => moveCard(cardId, laneId, board.cards.filter((c) => c.laneId === laneId && c.id !== cardId).length)}
          onArchive={(card) => void archiveCard(card)}
          onRestore={async (card) => {
            await restoreCard(card);
          }}
        />
      ) : null}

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
    </>
  );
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
