import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  type CSSProperties,
  type DragEvent,
  type KeyboardEvent,
  type ReactNode,
} from "react";
import {
  ArrowDown,
  ArrowUp,
  Copy,
  Ellipsis,
  Eye,
  ListChecks,
  MessageSquare,
  Paperclip,
} from "lucide-react";
import { cx } from "../../lib/cx";
import { Avatar } from "../../display/avatar";
import { RollingNumber } from "../../display/rolling-number";
import { IconButton } from "../../actions/icon-button";
import {
  announce,
  kanbanDrag,
  requestCardFocus,
  takeCardFocusRequest,
  useKanbanDrag,
  KANBAN_CARD_MIME,
} from "./kanban-dnd";
import { WorkMenu, useWorkMenu, type WorkMenuItem } from "./work-menu";
import { DUE_LOOK, dueStatus } from "./kanban-due";

export { dueStatus, type DueState, type DueStatus } from "./kanban-due";
import type { WorkPerson } from "./types";

type DateInput = Date | string | number;

export interface KanbanLabel {
  id: string;
  name: string;
  /** Label colour from the API (hex) or a token such as "var(--danger)". */
  color: string;
}

/** Set inline so the tint does not depend on the theme stylesheet being fresh. */
const PRIORITY_TONE = { low: "var(--success)", medium: "var(--warning)", high: "var(--danger)" } as const;

const PRIORITY_WORDS = { low: "Low", medium: "Medium", high: "High" } as const;

export interface KanbanCardData {
  id: string;
  /** Human-facing reference: "SCR-42". */
  ref?: string;
  title: string;
  labels?: KanbanLabel[];
  /** Tints the top bar of the card and names the level in it. */
  priority?: "low" | "medium" | "high";
  /** Due date as an ISO timestamp (UTC). */
  dueAt?: string | null;
  /** The card is finished; the due date then reads "Done". */
  done?: boolean;
  checklist?: { done: number; total: number };
  commentCount?: number;
  attachmentCount?: number;
  assignees?: WorkPerson[];
  /** The signed-in person watches this card. */
  watching?: boolean;
  /** A second line under the title: "University Grants Commission". */
  subtitle?: string;
  /** A figure under that, in mono: "৳12,00,000.00". */
  figure?: string;
  /** A status line at the start of the foot, before the due date: "Applied 10 Nov". */
  meta?: ReactNode;
  /** Extra content at the foot of the card, such as a status tag or a link. Links and buttons in it do not open the card. */
  extra?: ReactNode;
}

/** A lane as the card needs it for keyboard moves and the Move to menu. */
export interface KanbanLaneRef {
  id: string;
  name: string;
  /** Cards in the lane now, including a card being moved out of it. */
  count: number;
}

export type KanbanMoveHandler = (cardId: string, toLaneId: string, index: number) => void;

function plural(n: number, one: string, many = `${one}s`) {
  return `${n} ${n === 1 ? one : many}`;
}

function joinNames(names: string[]): string {
  if (names.length <= 1) return names.join("");
  return `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
}

export interface KanbanCardProps {
  card: KanbanCardData;
  /** The lane holding the card. With `lanes` and `onMove`, the card can be moved. */
  laneId?: string;
  /** Position in its lane, from 0. */
  index?: number;
  /** Every lane on the board, in order. Feeds arrow-key moves and the Move to menu. */
  lanes?: KanbanLaneRef[];
  /** Leave out when the person may not move cards: dragging, Space and the menu then disappear. */
  onMove?: KanbanMoveHandler;
  /** Enter or click opens the card. */
  onOpen?: (cardId: string) => void;
  /** Adds "Copy as prompt" to the card's menu (shown even when the card cannot be moved). */
  onCopyPrompt?: (cardId: string) => void;
  /** The card open in the side panel. */
  selected?: boolean;
  /** Force the lifted look (specimens). Real drags set it themselves. */
  dragging?: boolean;
  /** "Now" for due states; defaults to the current time. */
  now?: DateInput;
  /** How many assignee avatars to show before "+N". */
  maxAssignees?: number;
  className?: string;
}

/** A card on a board. Spec: design/components/standard/KanbanCard. */
export function KanbanCard({
  card,
  laneId,
  index = 0,
  lanes = [],
  onMove,
  onOpen,
  onCopyPrompt,
  selected,
  dragging,
  now,
  maxAssignees = 3,
  className,
}: KanbanCardProps) {
  const ref = useRef<HTMLElement>(null);
  const helpId = `bbkc${useId().replace(/:/g, "")}`;
  const drag = useKanbanDrag();
  const menu = useWorkMenu();

  const lane = lanes.find((l) => l.id === laneId);
  const movable = Boolean(onMove && lane);
  // Only movable copies follow the drag, so a read-only copy of the same card elsewhere never steals focus.
  const grabbed = movable && drag?.cardId === card.id;
  const keyboardGrab = grabbed && drag?.via === "keyboard";
  const due = card.dueAt
    ? dueStatus(card.dueAt, { done: card.done, now })
    : card.done
      ? dueStatus(0, { done: true })
      : null;

  // A card picked up with the keyboard keeps focus while it moves between lanes (and remounts).
  useLayoutEffect(() => {
    if (!movable) return;
    if ((keyboardGrab || takeCardFocusRequest(card.id)) && document.activeElement !== ref.current) ref.current?.focus();
  });

  // Dropping when focus leaves the card (Tab away, click elsewhere) keeps the move.
  useEffect(() => {
    if (!keyboardGrab) return;
    const el = ref.current;
    if (!el) return;
    const onBlur = () => {
      window.setTimeout(() => {
        const current = kanbanDrag.get();
        const active = document.activeElement as HTMLElement | null;
        if (current?.cardId === card.id && current.via === "keyboard" && active?.dataset.cardId !== card.id) {
          kanbanDrag.set(null);
        }
      }, 60);
    };
    el.addEventListener("blur", onBlur);
    return () => el.removeEventListener("blur", onBlur);
  }, [keyboardGrab, card.id]);

  const position = (l: KanbanLaneRef, i: number, count: number) => `${l.name}, position ${i + 1} of ${count}`;

  const moveTo = (toLaneId: string, toIndex: number) => {
    if (!onMove || !lane) return null;
    const target = lanes.find((l) => l.id === toLaneId);
    if (!target) return null;
    const sameLane = target.id === lane.id;
    const countAfter = sameLane ? lane.count : target.count + 1;
    const clamped = Math.max(0, Math.min(toIndex, countAfter - 1));
    if (sameLane && clamped === index) return null;
    onMove(card.id, target.id, clamped);
    return position(target, clamped, countAfter);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    if (event.target !== event.currentTarget) return;
    const key = event.key;
    if (key === "Enter" && !keyboardGrab) {
      event.preventDefault();
      onOpen?.(card.id);
      return;
    }
    if (!movable || !lane) return;
    if ((key === "m" || key === "M") && !event.ctrlKey && !event.metaKey && !event.altKey) {
      event.preventDefault();
      menu.setOpen(true);
      return;
    }
    if (key === "ContextMenu" || (key === "F10" && event.shiftKey)) {
      event.preventDefault();
      menu.setOpen(true);
      return;
    }
    if (key === " ") {
      event.preventDefault();
      if (!keyboardGrab) {
        kanbanDrag.set({ cardId: card.id, via: "keyboard", fromLaneId: lane.id, fromIndex: index });
        announce(
          `Picked up ${card.title}. ${position(lane, index, lane.count)}. Use the arrow keys to move, Space to drop, Escape to cancel.`,
        );
      } else {
        kanbanDrag.set(null);
        announce(`Dropped ${card.title} in ${position(lane, index, lane.count)}.`);
      }
      return;
    }
    if (!keyboardGrab) return;
    const laneIndex = lanes.findIndex((l) => l.id === lane.id);
    let result: string | null = null;
    switch (key) {
      case "ArrowUp":
        result = moveTo(lane.id, index - 1);
        break;
      case "ArrowDown":
        result = moveTo(lane.id, index + 1);
        break;
      case "Home":
        result = moveTo(lane.id, 0);
        break;
      case "End":
        result = moveTo(lane.id, lane.count - 1);
        break;
      case "ArrowLeft": {
        const prev = lanes[laneIndex - 1];
        if (prev) result = moveTo(prev.id, Math.min(index, prev.count));
        break;
      }
      case "ArrowRight": {
        const next = lanes[laneIndex + 1];
        if (next) result = moveTo(next.id, Math.min(index, next.count));
        break;
      }
      case "Escape": {
        event.preventDefault();
        const start = kanbanDrag.get();
        kanbanDrag.set(null);
        if (start && (start.fromLaneId !== lane.id || start.fromIndex !== index)) {
          requestCardFocus(card.id);
          onMove?.(card.id, start.fromLaneId, start.fromIndex);
        }
        const home = lanes.find((l) => l.id === start?.fromLaneId);
        announce(`Move cancelled. ${card.title} is back in ${home?.name ?? lane.name}.`);
        return;
      }
      default:
        return;
    }
    event.preventDefault();
    if (result) announce(`Moved to ${result}.`);
  };

  const onDragStart = (event: DragEvent<HTMLElement>) => {
    if (!movable || !lane) return;
    event.dataTransfer.effectAllowed = "move";
    event.dataTransfer.setData(KANBAN_CARD_MIME, card.id);
    event.dataTransfer.setData("text/plain", card.title);
    kanbanDrag.set({ cardId: card.id, via: "pointer", fromLaneId: lane.id, fromIndex: index });
  };

  const onDragEnd = () => {
    if (kanbanDrag.get()?.via === "pointer") kanbanDrag.set(null);
  };

  const menuItems: WorkMenuItem[] = lane
    ? [
        ...lanes.map<WorkMenuItem>((l, i) => ({
          id: `lane:${l.id}`,
          label: l.name,
          group: i === 0 ? "Move to" : undefined,
          checked: l.id === lane.id,
          disabled: l.id === lane.id,
        })),
        { id: "top", label: "Move to top", icon: ArrowUp, separatorBefore: true, disabled: index === 0 },
        { id: "bottom", label: "Move to bottom", icon: ArrowDown, disabled: index >= lane.count - 1 },
      ]
    : [];
  if (onCopyPrompt) menuItems.push({ id: "copy-prompt", label: "Copy as prompt", icon: Copy, separatorBefore: menuItems.length > 0 });

  const onMenuSelect = (id: string) => {
    if (id === "copy-prompt") {
      onCopyPrompt?.(card.id);
      return;
    }
    if (!lane) return;
    // The card may land in another lane and remount; focus goes back to it, not to the page.
    requestCardFocus(card.id);
    let result: string | null = null;
    if (id === "top") result = moveTo(lane.id, 0);
    else if (id === "bottom") result = moveTo(lane.id, lane.count - 1);
    else if (id.startsWith("lane:")) {
      const target = lanes.find((l) => `lane:${l.id}` === id);
      if (target) result = moveTo(target.id, target.count);
    }
    if (result) announce(`Moved ${card.title} to ${result}.`);
  };

  const labels = card.labels ?? [];
  const priorityWord = card.priority ? PRIORITY_WORDS[card.priority] : null;
  const priorityStyle = card.priority
    ? ({ "--cl-soft": `color-mix(in srgb, ${PRIORITY_TONE[card.priority]} 10%, var(--surface))` } as CSSProperties)
    : undefined;
  const assignees = card.assignees ?? [];
  const shownAssignees = assignees.slice(0, maxAssignees);
  const hiddenAssignees = assignees.length - shownAssignees.length;
  const checklist = card.checklist && card.checklist.total > 0 ? card.checklist : undefined;

  const summary = [
    priorityWord && `${priorityWord} priority`,
    labels.length > 0 && `Labels: ${labels.map((l) => l.name).join(", ")}`,
    checklist && `${checklist.done} of ${plural(checklist.total, "checklist item")} done`,
    card.commentCount ? plural(card.commentCount, "comment") : null,
    card.attachmentCount ? plural(card.attachmentCount, "file") : null,
    assignees.length > 0 && `Assigned to ${joinNames(assignees.map((p) => p.name))}`,
    card.watching && "You are watching",
    card.ref,
  ]
    .filter(Boolean)
    .join(". ");
  const help = movable
    ? "Enter opens. Space picks up to move, M opens the Move to menu."
    : onOpen
      ? "Enter opens."
      : "";

  const DueIcon = due ? DUE_LOOK[due.state].icon : null;
  const hasMeta = Boolean(card.meta || due || checklist || card.commentCount || card.attachmentCount || card.watching);
  const selectedStyle = selected ? ({ "--bb-line": "var(--accent)" } as CSSProperties) : undefined;

  return (
    <article
      ref={ref}
      data-card-id={card.id}
      data-priority={card.priority}
      tabIndex={0}
      aria-label={due ? `${card.title}, ${due.label}` : card.title}
      aria-describedby={helpId}
      aria-current={selected ? "true" : undefined}
      aria-grabbed={movable ? grabbed : undefined}
      draggable={movable}
      onDragStart={onDragStart}
      onDragEnd={onDragEnd}
      onKeyDown={onKeyDown}
      onClick={(event) => {
        if ((event.target as HTMLElement).closest("button, a, [role=menu]")) return;
        onOpen?.(card.id);
      }}
      className={cx(
        "bb-kcard bb-cut group relative",
        (dragging || grabbed) && "bb-kcard--dragging",
        selected && "border-accent",
        !movable && "cursor-pointer",
        className,
      )}
      style={priorityStyle ? { ...selectedStyle, ...priorityStyle } : selectedStyle}
    >
      {priorityWord && (
        <div className="bb-kcard__labels">
          <span className="bb-kcard__label bb-kcard__priority" style={{ "--chip": card.priority ? PRIORITY_TONE[card.priority] : undefined } as CSSProperties}>
            {priorityWord}
          </span>
        </div>
      )}
      {labels.length > 0 && (
        <div className={cx("bb-kcard__labels", movable && !priorityWord && "pr-7")}>
          {labels.map((label) => (
            <span
              key={label.id}
              className="bb-kcard__label"
              style={{ "--chip": label.color } as CSSProperties}
              title={label.name}
            />
          ))}
        </div>
      )}
      <span className={cx("bb-kcard__title", movable && labels.length === 0 && "pr-7")}>{card.title}</span>
      {card.subtitle && <span className="bb-kcard__sub type-meta text-text-muted">{card.subtitle}</span>}
      {card.figure && (
        <span className="bb-kcard__figure bb-mono type-ui font-medium text-text">
          <RollingNumber value={card.figure} id={`card:${card.id}`} />
        </span>
      )}
      {(hasMeta || assignees.length > 0) && (
        <div className="bb-kcard__foot">
          <span className="bb-kcard__meta">
            {card.meta}
            {due && DueIcon && (
              <span className={DUE_LOOK[due.state].className}>
                <DueIcon className="bb-ico" aria-hidden />
                {due.text}
              </span>
            )}
            {checklist && (
              <span className={checklist.done === checklist.total ? "is-done" : undefined}>
                <ListChecks className="bb-ico" aria-hidden />
                {checklist.done}/{checklist.total}
              </span>
            )}
            {Boolean(card.commentCount) && (
              <span>
                <MessageSquare className="bb-ico" aria-hidden />
                {card.commentCount}
              </span>
            )}
            {Boolean(card.attachmentCount) && (
              <span>
                <Paperclip className="bb-ico" aria-hidden />
                {card.attachmentCount}
              </span>
            )}
            {card.watching && (
              <span title="You are watching">
                <Eye className="bb-ico" aria-hidden />
              </span>
            )}
          </span>
          {assignees.length > 0 && (
            <span className="bb-avatars">
              {shownAssignees.map((p) => (
                <Avatar
                  key={p.id}
                  name={p.name}
                  color={p.role.color}
                  src={p.avatarUrl}
                  size="sm"
                  className="bb-on-raised"
                />
              ))}
              {hiddenAssignees > 0 && (
                <span
                  className="bb-avatar bb-avatar--sm bb-cut bb-on-raised"
                  style={{ "--role": "var(--text-muted)" } as CSSProperties}
                  aria-hidden
                >
                  +{hiddenAssignees}
                </span>
              )}
            </span>
          )}
        </div>
      )}
      {card.extra ? <div className="bb-kcard__extra flex min-w-0 flex-wrap items-center gap-2">{card.extra}</div> : null}
      {card.ref && <span className={cx("bb-kcard__id", movable && "pr-8 [@media(hover:none)]:pr-14")}>{card.ref}</span>}
      <span id={helpId} className="bb-sr">
        {[summary, help].filter(Boolean).join(". ")}
      </span>
      {(movable || onCopyPrompt) && (
        <span
          className={cx(
            "absolute top-1.5 right-1.5 opacity-0 transition-opacity",
            "group-hover:opacity-100 group-focus-within:opacity-100 [@media(hover:none)]:opacity-100",
            menu.open && "opacity-100",
          )}
        >
          <IconButton
            ref={menu.anchorRef}
            label={movable ? `Move ${card.title}` : `Actions for ${card.title}`}
            tooltip={movable ? "Move to" : "Actions"}
            shortcut={movable ? "M" : undefined}
            icon={Ellipsis}
            size="sm"
            aria-haspopup="menu"
            aria-expanded={menu.open}
            onClick={() => menu.setOpen(!menu.open)}
          />
          <WorkMenu
            label={movable ? `Move ${card.title}` : `Actions for ${card.title}`}
            items={menuItems}
            open={menu.open}
            onClose={menu.close}
            onSelect={onMenuSelect}
            anchorRef={menu.anchorRef}
          />
        </span>
      )}
    </article>
  );
}
