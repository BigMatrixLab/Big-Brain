import { Fragment, useEffect, useRef, useState, type CSSProperties, type DragEvent, type FormEvent, type KeyboardEvent } from "react";
import { ChevronLeft, ChevronRight, Ellipsis, Plus, RotateCcw, CircleAlert } from "lucide-react";
import { cardCodeStyle } from "../../lib/card-code";
import { cx } from "../../lib/cx";
import { Button } from "../../actions/button";
import { IconButton } from "../../actions/icon-button";
import { LoadingRegion, Skeleton } from "../../display/loader";
import { RollingNumber } from "../../display/rolling-number";
import { KanbanCard, type KanbanCardData, type KanbanLaneRef, type KanbanMoveHandler } from "./kanban-card";
import { announce, kanbanDrag, useKanbanDrag, KANBAN_CARD_MIME } from "./kanban-dnd";

/** MIME type on a lane drag, so card drop zones ignore it. */
export const KANBAN_LANE_MIME = "application/x-bb-lane";
import { WorkMenu, useWorkMenu, type WorkMenuItem } from "./work-menu";

type DateInput = Date | string | number;

export interface KanbanLaneData {
  id: string;
  name: string;
  /** Work-in-progress limit. Going over turns the count indigo. */
  wipLimit?: number | null;
  /** A short figure beside the count, such as the lane's total: "৳41.8 lakh". */
  meta?: string;
}

/** An extra lane action for the lane menu ("Set limit", "Archive lane"). */
export type KanbanLaneAction = WorkMenuItem;

export interface KanbanLaneProps {
  lane: KanbanLaneData;
  cards: KanbanCardData[];
  /** Every lane on the board, in order, with counts. Needed for moving cards between lanes. */
  lanes?: KanbanLaneRef[];
  /** Leave out when the person may not move cards. */
  onMove?: KanbanMoveHandler;
  onOpenCard?: (cardId: string) => void;
  /** Adds "Copy as prompt" to every card's menu. */
  onCopyPrompt?: (cardId: string) => void;
  selectedCardId?: string;
  /**
   * Adds a card with the typed title. Leave out when the person may not add cards:
   * the Add card controls and the N shortcut then disappear. Reject the promise to
   * keep the title in the box and show the error.
   */
  onAddCard?: (laneId: string, title: string) => void | Promise<void>;
  /** How many cards the lane holds in all, when `cards` holds only the first pages. Shown as the count. */
  total?: number;
  /**
   * Fetches the next page of cards. With `total` above the cards shown, the lane ends with a "Load more" button,
   * and scrolling it into view loads the next page by itself. Reject the promise to show the error and Retry.
   */
  onLoadMore?: () => void | Promise<void>;
  /** Collapsed lanes show only their name and count. */
  collapsed?: boolean;
  onCollapsedChange?: (collapsed: boolean) => void;
  /** Extra items for the Lane actions menu. */
  actions?: KanbanLaneAction[];
  onAction?: (laneId: string, actionId: string) => void;
  /** Cards are loading: shows skeleton cards. */
  loading?: boolean;
  /** Cards could not load. Shows the message and Retry. */
  error?: string;
  onRetry?: () => void;
  /** Force the drop target look (specimens). Real drags set it themselves. */
  dropTarget?: boolean;
  /** Open the inline Add card box (specimens). */
  defaultAdding?: boolean;
  /**
   * The lane can be dragged by its header to another place on the board. The board row tracks
   * where it would land (see the Projects board); the lane only starts and ends the drag.
   */
  onLaneDragStart?: (laneId: string, width: number) => void;
  onLaneDragEnd?: () => void;
  /** This lane is the one being dragged: it fades in place while the board shows where it will land. */
  laneDragging?: boolean;
  /** This lane just landed after a drag: it settles in with a short animation. */
  laneLanded?: boolean;
  now?: DateInput;
  className?: string;
}

/** End of a lane that holds more cards than are loaded: a button, and the next page loads itself when this scrolls into view. */
function LoadMore({ remaining, onLoadMore }: { remaining: number; onLoadMore: () => void | Promise<void> }) {
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);
  const ref = useRef<HTMLButtonElement>(null);
  const run = async () => {
    if (busy) return;
    setBusy(true);
    setFailed(null);
    try {
      await onLoadMore();
    } catch (err) {
      setFailed(err instanceof Error ? err.message : "Could not load more cards.");
    } finally {
      setBusy(false);
    }
  };
  const latest = useRef(run);
  latest.current = run;
  useEffect(() => {
    const el = ref.current;
    if (!el || failed || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting)) void latest.current();
    }, { rootMargin: "120px" });
    io.observe(el);
    return () => io.disconnect();
  }, [failed, remaining]);
  return (
    <div className="flex flex-col gap-1">
      {failed ? (
        <span className="bb-field__error" role="alert">
          <CircleAlert className="bb-ico" aria-hidden />
          {failed}
        </span>
      ) : null}
      <Button ref={ref} variant="secondary" size="sm" busy={busy} busyLabel="Loading..." icon={failed ? RotateCcw : undefined} onClick={() => void run()}>
        {failed ? "Retry" : `Load more (${remaining} left)`}
      </Button>
    </div>
  );
}

function countDropIndex(container: HTMLElement, clientY: number, draggedId: string | undefined): number {
  const cards = Array.from(container.querySelectorAll<HTMLElement>("[data-card-id]")).filter(
    (el) => el.dataset.cardId !== draggedId,
  );
  let index = 0;
  for (const el of cards) {
    const rect = el.getBoundingClientRect();
    if (clientY > rect.top + rect.height / 2) index += 1;
  }
  return index;
}

/** Where a dragged card will land: opens to the card's height between the cards it will sit between. */
function DropSlot({ height }: { height: number }) {
  return <div className="bb-kdrop" style={{ "--h": `${height}px` } as CSSProperties} aria-hidden />;
}

/** A list on a board. Spec: design/components/standard/KanbanLane. */
export function KanbanLane({
  lane,
  cards,
  lanes,
  onMove,
  onOpenCard,
  onCopyPrompt,
  selectedCardId,
  onAddCard,
  total,
  onLoadMore,
  collapsed = false,
  onCollapsedChange,
  actions = [],
  onAction,
  loading,
  error,
  onRetry,
  dropTarget,
  defaultAdding = false,
  onLaneDragStart,
  onLaneDragEnd,
  laneDragging = false,
  laneLanded = false,
  now,
  className,
}: KanbanLaneProps) {
  const drag = useKanbanDrag();
  const menu = useWorkMenu();
  const [over, setOver] = useState(false);
  const dropIndex = useRef(0);
  /** Where a pointer drag would land, among the lane's other cards; the drop slot opens there. */
  const [dropAt, setDropAt] = useState<number | null>(null);
  /** The dragged card's height, so the slot it opens is the size of the card. */
  const dragHeight = useRef(56);
  /** The card that just landed here, for its settle animation. */
  const [landed, setLanded] = useState<string | null>(null);
  const [adding, setAdding] = useState(defaultAdding);
  const [draft, setDraft] = useState("");
  const [saving, setSaving] = useState(false);
  const [addError, setAddError] = useState<string | null>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const addButtonRef = useRef<HTMLButtonElement>(null);

  const count = cards.length;
  /** The figure people see: all the lane's cards, not only the pages loaded so far. */
  const shown = total ?? count;
  const allLanes = lanes ?? [{ id: lane.id, name: lane.name, count: shown }];
  const limit = lane.wipLimit ?? undefined;
  const overLimit = limit !== undefined && shown > limit;
  const remaining = Math.max(0, shown - count);
  const canDrop = Boolean(onMove);

  const startAdding = () => {
    if (!onAddCard) return;
    setAdding(true);
    setAddError(null);
    if (collapsed) onCollapsedChange?.(false);
    // The box mounts on the next render.
    window.setTimeout(() => inputRef.current?.focus(), 0);
  };

  const stopAdding = () => {
    setAdding(false);
    setDraft("");
    setAddError(null);
    window.setTimeout(() => addButtonRef.current?.focus(), 0);
  };

  const submit = async (event?: FormEvent) => {
    event?.preventDefault();
    const title = draft.trim();
    if (!onAddCard || saving) return;
    if (!title) {
      setAddError("Type a title for the card.");
      return;
    }
    setSaving(true);
    try {
      await onAddCard(lane.id, title);
      setDraft("");
      setAddError(null);
      inputRef.current?.focus();
    } catch (err) {
      setAddError(
        err instanceof Error && err.message ? err.message : "Card not added. Check your connection and try again.",
      );
    } finally {
      setSaving(false);
    }
  };

  const onLaneKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    const target = event.target as HTMLElement;
    if (target.closest("input, textarea, [role=menu]")) return;
    if ((event.key === "n" || event.key === "N") && !event.ctrlKey && !event.metaKey && !event.altKey && onAddCard) {
      if (kanbanDrag.get()?.via === "keyboard") return;
      event.preventDefault();
      startAdding();
    }
  };

  const isCardDrag = (event: DragEvent) => canDrop && event.dataTransfer.types.includes(KANBAN_CARD_MIME);

  const onDragOver = (event: DragEvent<HTMLElement>) => {
    if (!isCardDrag(event)) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = "move";
    dropIndex.current = collapsed ? count : countDropIndex(event.currentTarget, event.clientY, drag?.cardId);
    if (!over) {
      const dragged = drag ? document.querySelector<HTMLElement>(`[data-card-id="${CSS.escape(drag.cardId)}"]`) : null;
      if (dragged) dragHeight.current = dragged.offsetHeight;
      setOver(true);
    }
    if (!collapsed && dropAt !== dropIndex.current) setDropAt(dropIndex.current);
  };

  const onDragLeave = (event: DragEvent<HTMLElement>) => {
    if (event.currentTarget.contains(event.relatedTarget as Node | null)) return;
    setOver(false);
    setDropAt(null);
  };

  // A drag that ends anywhere (dropped elsewhere, Escape) closes this lane's slot.
  useEffect(() => {
    if (!drag) {
      setOver(false);
      setDropAt(null);
    }
  }, [drag]);

  useEffect(() => {
    if (!landed) return;
    const timer = window.setTimeout(() => setLanded(null), 700);
    return () => window.clearTimeout(timer);
  }, [landed]);

  const onDrop = (event: DragEvent<HTMLElement>) => {
    if (!isCardDrag(event) || !onMove) return;
    event.preventDefault();
    setOver(false);
    setDropAt(null);
    const cardId = event.dataTransfer.getData(KANBAN_CARD_MIME);
    const start = kanbanDrag.get();
    kanbanDrag.set(null);
    if (!cardId) return;
    const index = dropIndex.current;
    if (start?.fromLaneId === lane.id && start.fromIndex === index) return;
    onMove(cardId, lane.id, index);
    setLanded(cardId);
    const moved = cards.find((c) => c.id === cardId);
    const total = start?.fromLaneId === lane.id ? count : count + 1;
    announce(`Moved ${moved?.title ?? "card"} to ${lane.name}, position ${index + 1} of ${total}.`);
  };

  const menuItems: WorkMenuItem[] = [
    ...(onCollapsedChange
      ? [
          {
            id: "__collapse",
            label: collapsed ? "Expand lane" : "Collapse lane",
            icon: collapsed ? ChevronRight : ChevronLeft,
          },
        ]
      : []),
    ...actions.map((a, i) => (i === 0 && onCollapsedChange ? { ...a, separatorBefore: true } : a)),
  ];

  const onMenuSelect = (id: string) => {
    if (id === "__collapse") onCollapsedChange?.(!collapsed);
    else onAction?.(lane.id, id);
  };

  const showDrop = dropTarget || over;
  const countText = limit !== undefined ? `${shown}/${limit}` : String(shown);
  const countLabel =
    limit !== undefined
      ? `${shown} ${shown === 1 ? "card" : "cards"}, limit ${limit}${overLimit ? `, over the limit by ${shown - limit}` : ""}`
      : `${shown} ${shown === 1 ? "card" : "cards"}`;

  return (
    <section
      aria-label={lane.name}
      className={cx(
        "bb-lane bb-cut flex-none",
        showDrop && "bb-lane--drop",
        collapsed && "w-auto min-w-[180px]",
        laneDragging && "bb-lane--dragging",
        laneLanded && "bb-lane--landed",
        className,
      )}
      data-lane-id={lane.id}
      style={cardCodeStyle(lane.name)}
      onKeyDown={onLaneKeyDown}
      onDragOver={onDragOver}
      onDragEnter={onDragOver}
      onDragLeave={onDragLeave}
      onDrop={onDrop}
    >
      <div
        className={cx("bb-lane__head", onLaneDragStart && "bb-lane__head--grab")}
        draggable={Boolean(onLaneDragStart)}
        title={onLaneDragStart ? "Drag to move the lane" : undefined}
        onDragStart={
          onLaneDragStart
            ? (event) => {
                event.dataTransfer.effectAllowed = "move";
                event.dataTransfer.setData(KANBAN_LANE_MIME, lane.id);
                const section = event.currentTarget.closest("section");
                if (section) event.dataTransfer.setDragImage(section, 24, 20);
                onLaneDragStart(lane.id, section?.offsetWidth ?? 272);
              }
            : undefined
        }
        onDragEnd={onLaneDragEnd}
      >
        <h3 className="bb-label m-0">
          {lane.name}{" "}
          <span
            className={cx("bb-lane__count", overLimit && "bg-attention-soft text-attention")}
            title={overLimit ? `Over the limit of ${limit}. Finish a card before starting another.` : undefined}
          >
            <span aria-hidden>{countText}</span>
            <span className="bb-sr">{countLabel}</span>
          </span>
          {lane.meta ? <span className="bb-mono type-meta ml-2 font-normal text-text-muted"><RollingNumber value={lane.meta} id={`lane:${lane.id}`} /></span> : null}
        </h3>
        <span className="bb-lane__tools">
          {collapsed && onCollapsedChange ? (
            <IconButton
              label={`Expand ${lane.name}`}
              icon={ChevronRight}
              size="sm"
              onClick={() => onCollapsedChange(false)}
            />
          ) : (
            onAddCard && (
              <IconButton label={`Add card to ${lane.name}`} shortcut="N" icon={Plus} size="sm" onClick={startAdding} />
            )
          )}
          {menuItems.length > 0 && (
            <span className="relative inline-flex">
              <IconButton
                ref={menu.anchorRef}
                label="Lane actions"
                icon={Ellipsis}
                size="sm"
                aria-haspopup="menu"
                aria-expanded={menu.open}
                onClick={() => menu.setOpen(!menu.open)}
              />
              <WorkMenu
                label={`${lane.name} actions`}
                items={menuItems}
                open={menu.open}
                onClose={menu.close}
                onSelect={onMenuSelect}
                anchorRef={menu.anchorRef}
              />
            </span>
          )}
        </span>
      </div>

      {!collapsed && (
        <>
          {loading ? (
            <LoadingRegion label={`Loading cards in ${lane.name}`} className="flex flex-col gap-2">
              {[0, 1, 2].map((i) => (
                <div key={i} className="bb-kcard bb-cut cursor-default" aria-hidden>
                  <Skeleton width={64} height={6} />
                  <Skeleton width={i === 1 ? "60%" : "85%"} />
                  <span className="flex items-center justify-between">
                    <Skeleton width={90} height={10} />
                    <Skeleton shape="avatar" width={24} />
                  </span>
                </div>
              ))}
            </LoadingRegion>
          ) : error ? (
            <div className="flex flex-col items-start gap-2 px-1 py-2 text-[13px]">
              <span className="flex items-start gap-1.5 text-danger">
                <CircleAlert className="bb-ico mt-0.5" aria-hidden />
                <span role="alert">{error}</span>
              </span>
              {onRetry && (
                <Button variant="secondary" size="sm" icon={RotateCcw} onClick={onRetry}>
                  Retry
                </Button>
              )}
            </div>
          ) : cards.length === 0 && !adding ? (
            dropAt !== null ? (
              <DropSlot height={dragHeight.current} />
            ) : (
              <p className="bb-muted m-0 px-1 py-3 text-center text-[13px]">
                {showDrop ? "Drop the card here" : onAddCard ? "No cards yet. Add the first one." : "No cards yet."}
              </p>
            )
          ) : (
            <>
              {(() => {
                // The slot counts only the other cards (the dragged one still shows where it came from).
                let slot = 0;
                return cards.map((card, index) => {
                  const isDragged = drag?.via === "pointer" && card.id === drag.cardId;
                  const before = !isDragged && dropAt === slot;
                  if (!isDragged) slot += 1;
                  return (
                    <Fragment key={card.id}>
                      {before ? <DropSlot height={dragHeight.current} /> : null}
                      <KanbanCard
                        card={card}
                        laneId={lane.id}
                        index={index}
                        lanes={allLanes}
                        onMove={onMove}
                        onOpen={onOpenCard}
                        onCopyPrompt={onCopyPrompt}
                        selected={selectedCardId === card.id}
                        now={now}
                        className={landed === card.id ? "bb-kcard--landed" : undefined}
                      />
                    </Fragment>
                  );
                });
              })()}
              {onLoadMore && remaining > 0 ? <LoadMore remaining={remaining} onLoadMore={onLoadMore} /> : null}
              {dropAt !== null && dropAt >= cards.filter((c) => !(drag?.via === "pointer" && c.id === drag.cardId)).length ? (
                <DropSlot height={dragHeight.current} />
              ) : null}
            </>
          )}

          {onAddCard &&
            !loading &&
            !error &&
            (adding ? (
              <form className="flex flex-col gap-2" onSubmit={submit}>
                <textarea
                  ref={inputRef}
                  className={cx("bb-textarea min-h-[64px] resize-none", addError && "bb-input--error")}
                  aria-label={`Title of the new card in ${lane.name}`}
                  aria-invalid={addError ? true : undefined}
                  aria-describedby={addError ? `${lane.id}-add-error` : undefined}
                  placeholder="What needs doing?"
                  value={draft}
                  rows={2}
                  disabled={saving}
                  onChange={(e) => {
                    setDraft(e.target.value);
                    if (addError && e.target.value.trim()) setAddError(null);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                      e.preventDefault();
                      void submit();
                    } else if (e.key === "Escape") {
                      e.preventDefault();
                      stopAdding();
                    }
                  }}
                />
                {addError && (
                  <span id={`${lane.id}-add-error`} className="bb-field__error" role="alert">
                    <CircleAlert className="bb-ico" aria-hidden />
                    {addError}
                  </span>
                )}
                <span className="flex items-center gap-2">
                  <Button type="submit" size="sm" icon={Plus} busy={saving} busyLabel="Adding...">
                    Add card
                  </Button>
                  <Button variant="ghost" size="sm" onClick={stopAdding}>
                    Cancel
                  </Button>
                </span>
              </form>
            ) : (
              <button ref={addButtonRef} type="button" className="bb-lane__add" onClick={startAdding}>
                <Plus className="bb-ico" aria-hidden />
                Add card
              </button>
            ))}
        </>
      )}
    </section>
  );
}
