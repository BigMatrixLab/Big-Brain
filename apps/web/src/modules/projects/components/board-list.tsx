"use client";

import { useId, useRef, useState, type CSSProperties, type FormEvent, type MouseEvent } from "react";
import { Calendar, CircleAlert, Copy, Ellipsis, Maximize2, Plus, Tag, UserPlus } from "lucide-react";
import type { Board, CardSummary, CardUpdateInput } from "@big-brain/types";
import { dhakaDayKey, formatDayKey, formatShortDate } from "@big-brain/shared";
import {
  Avatar,
  Button,
  Chip,
  cx,
  DateCalendar,
  dueStatus,
  GroupedTable,
  IconButton,
  Menu,
  type GroupedTableColumn,
  type GroupedTableGroup,
  type GroupedTableTone,
  type MenuEntry,
} from "@big-brain/ui";
import { dueOnToIso } from "../lib/board";
import { PRIORITIES, priorityLabel } from "../lib/priority";
import { PriorityDot } from "./priority-dot";
import { DueTag } from "./card-fields";

export interface BoardListProps {
  board: Board;
  /** The cards the filters leave. */
  cards: readonly CardSummary[];
  /** Open cards per lane in all. Leave out while filtering (every card is loaded then). */
  totals?: Record<string, number>;
  /** Loads the next page of a lane; reject to show Retry. */
  onLoadMore?: (laneId: string) => void | Promise<void>;
  canEdit: boolean;
  selectedId?: string;
  /** Deactivated people the assignee picker leaves out (unless already on the card). */
  hiddenIds: ReadonlySet<string>;
  onOpen: (cardId: string) => void;
  /** Adds "Copy as prompt" to each row's menu. */
  onCopyPrompt?: (cardId: string) => void;
  onSave: (card: CardSummary, input: CardUpdateInput) => void;
  onMove: (card: CardSummary, laneId: string) => void;
  onAddCard: (laneId: string, title: string) => Promise<void>;
}

const LANE_TONES: GroupedTableTone[] = ["lane-1", "lane-2", "lane-3", "lane-4", "lane-5", "lane-6"];

/** Cell buttons: they open their editor in place, so a click on them never opens the card. */
const CELL = "bb-gtable__cell focus-visible:shadow-focus";

/**
 * The board as a list: a group per lane (Done lanes start closed), a row per card. A click on a row
 * opens the card; a click on its assignees, priority or due date edits that in place.
 */
export function BoardList({ board, cards, totals, onLoadMore, canEdit, selectedId, hiddenIds, onOpen, onCopyPrompt, onSave, onMove, onAddCard }: BoardListProps) {
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});
  const closed = Object.fromEntries(board.lanes.map((l) => [l.id, collapsed[l.id] ?? l.done]));
  const members = [...board.project.members].sort((a, b) => a.person.name.localeCompare(b.person.name));

  const columns: GroupedTableColumn<CardSummary>[] = [
    {
      id: "card",
      header: "Card",
      cell: (c) => (
        <span className="bb-cardcell flex min-w-[14rem] flex-col gap-0.5">
          <span className={cx("bb-cardcell__title", c.done && "bb-muted line-through")}>{c.title}</span>
          <span className="bb-cardcell__meta bb-muted type-meta">
            <span className="bb-cardcell__ref bb-mono">{c.ref}</span>
          </span>
        </span>
      ),
    },
    { id: "assignees", header: "Assignees", width: "160px", cell: (c) => <AssigneesCell card={c} members={members} hiddenIds={hiddenIds} editable={canEdit} onSave={onSave} /> },
    { id: "labels", header: "Labels", cell: (c) => <LabelsCell card={c} board={board} editable={canEdit} onSave={onSave} /> },
    { id: "priority", header: "Priority", cell: (c) => <PriorityCell card={c} editable={canEdit} onSave={onSave} /> },
    { id: "due", header: "Due date", width: "150px", cell: (c) => <DueCell card={c} editable={canEdit} onSave={onSave} /> },
    {
      id: "actions",
      header: "Actions",
      hideHeader: true,
      width: "48px",
      cell: (c) => <RowMenu card={c} board={board} canEdit={canEdit} onOpen={onOpen} onMove={onMove} onCopyPrompt={onCopyPrompt} />,
    },
  ];

  // Each lane its own colour, in board order; Done lanes are always green.
  const open = board.lanes.filter((l) => !l.done);
  const toneOf = (lane: Board["lanes"][number]): GroupedTableTone => (lane.done ? "done" : LANE_TONES[open.indexOf(lane) % LANE_TONES.length] ?? "neutral");

  const groups: GroupedTableGroup<CardSummary>[] = board.lanes.map((lane) => {
    const rows = cards.filter((c) => c.laneId === lane.id);
    const all = totals?.[lane.id] ?? rows.length;
    const left = Math.max(0, all - rows.length);
    const over = lane.wipLimit !== null && all > lane.wipLimit;
    return {
      id: lane.id,
      name: lane.name,
      tone: toneOf(lane),
      rows,
      meta:
        lane.wipLimit !== null ? (
          <span className={cx(over && "bb-gtable__over")}>
            Limit {lane.wipLimit}
            {over ? <span className="bb-sr">, over the limit</span> : null}
          </span>
        ) : undefined,
      empty: <span className="bb-muted">No cards in {lane.name}.</span>,
      footer:
        left > 0 && onLoadMore ? (
          <div className="flex flex-col gap-1">
            <LoadMoreRow laneName={lane.name} left={left} onLoad={() => onLoadMore(lane.id)} />
            {canEdit ? <AddCardRow laneName={lane.name} onAdd={(title) => onAddCard(lane.id, title)} /> : null}
          </div>
        ) : canEdit ? (
          <AddCardRow laneName={lane.name} onAdd={(title) => onAddCard(lane.id, title)} />
        ) : undefined,
    };
  });

  const listTotal = totals ? board.lanes.reduce((n, l) => n + (totals[l.id] ?? 0), 0) : cards.length;

  return (
    <GroupedTable
      caption={`${board.project.name} tasks`}
      title="Tasks"
      titleMeta={`${listTotal} ${listTotal === 1 ? "card" : "cards"}`}
      columns={columns}
      groups={groups}
      countNoun={["card", "cards"]}
      getRowId={(c) => c.id}
      onRowClick={(c) => onOpen(c.id)}
      selectedRowId={selectedId}
      collapsed={closed}
      onCollapsedChange={(id, value) => setCollapsed((c) => ({ ...c, [id]: value }))}
    />
  );
}

function names(card: CardSummary) {
  return card.assignees.map((p) => p.name).join(", ");
}

function AssigneesCell({
  card,
  members,
  hiddenIds,
  editable,
  onSave,
}: {
  card: CardSummary;
  members: Board["project"]["members"];
  hiddenIds: ReadonlySet<string>;
  editable: boolean;
  onSave: BoardListProps["onSave"];
}) {
  const ids = card.assignees.map((a) => a.id);
  const who = names(card);
  const content =
    card.assignees.length === 0 ? (
      <span className="bb-muted inline-flex items-center gap-1.5">
        {editable ? <UserPlus className="bb-ico" aria-hidden /> : null}
        {editable ? "Assign" : "Nobody"}
      </span>
    ) : (
      <span className="bb-avatars relative inline-flex items-center">
        {card.assignees.slice(0, 3).map((p) => (
          <Avatar key={p.id} name={p.name} color={p.role.color} src={p.avatarUrl} size="sm" aria-hidden />
        ))}
        {card.assignees.length > 3 ? <span className="bb-muted type-meta ml-1">+{card.assignees.length - 3}</span> : null}
      </span>
    );
  if (!editable) {
    return (
      <span title={who || undefined}>
        {who ? <span className="bb-sr">{who}</span> : null}
        {content}
      </span>
    );
  }
  const offered = members.filter((m) => !hiddenIds.has(m.person.id) || ids.includes(m.person.id));
  return (
    <Menu
      label={`Assignees of ${card.ref}`}
      searchPlaceholder="Search members"
      emptyText="No member matches"
      items={offered.map((m) => ({
        id: m.person.id,
        kind: "checkbox" as const,
        label: m.person.name,
        description: m.person.role.name,
        leading: <Avatar name={m.person.name} src={m.person.avatarUrl} color={m.person.role.color} size="sm" />,
        checked: ids.includes(m.person.id),
        onSelect: () => onSave(card, { assigneeIds: ids.includes(m.person.id) ? ids.filter((x) => x !== m.person.id) : [...ids, m.person.id] }),
      }))}
      trigger={
        <button type="button" className={CELL} title={who || undefined} aria-label={`Assignees of ${card.ref}: ${who || "nobody"}. Change`}>
          {content}
        </button>
      }
    />
  );
}

function LabelsCell({ card, board, editable, onSave }: { card: CardSummary; board: Board; editable: boolean; onSave: BoardListProps["onSave"] }) {
  const ids = card.labels.map((l) => l.id);
  const content =
    card.labels.length === 0 ? (
      <span className="bb-muted inline-flex items-center gap-1.5">
        {editable ? <Tag className="bb-ico" aria-hidden /> : null}
        {editable ? "Add label" : "None"}
      </span>
    ) : (
      <span className="flex min-w-[10rem] flex-wrap items-center gap-1">
        {card.labels.map((l) => (
          <Chip key={l.id} label={l.name} swatch={l.color} />
        ))}
      </span>
    );
  if (!editable || board.labels.length === 0) return content;
  const list = card.labels.map((l) => l.name).join(", ");
  return (
    <Menu
      label={`Labels of ${card.ref}`}
      items={board.labels.map((l) => ({
        id: l.id,
        kind: "checkbox" as const,
        label: l.name,
        leading: <span className="bb-chip__swatch" style={{ "--chip": l.color } as CSSProperties} aria-hidden />,
        checked: ids.includes(l.id),
        onSelect: () => onSave(card, { labelIds: ids.includes(l.id) ? ids.filter((x) => x !== l.id) : [...ids, l.id] }),
      }))}
      trigger={
        <button type="button" className={CELL} aria-label={`Labels of ${card.ref}: ${list || "none"}. Change`}>
          {content}
        </button>
      }
    />
  );
}

function PriorityCell({ card, editable, onSave }: { card: CardSummary; editable: boolean; onSave: BoardListProps["onSave"] }) {
  const content = (
    <span className="inline-flex items-center gap-1.5">
      <PriorityDot priority={card.priority} />
      {priorityLabel(card.priority)}
    </span>
  );
  if (!editable) return content;
  return (
    <Menu
      label={`Priority of ${card.ref}`}
      items={PRIORITIES.map((p) => ({
        id: p.value,
        kind: "radio" as const,
        label: p.label,
        description: p.hint,
        checked: card.priority === p.value,
        onSelect: () => onSave(card, { priority: p.value }),
      }))}
      trigger={
        <button type="button" className={CELL} aria-label={`Priority of ${card.ref}: ${priorityLabel(card.priority)}. Change`}>
          {content}
        </button>
      }
    />
  );
}

function DueCell({ card, editable, onSave }: { card: CardSummary; editable: boolean; onSave: BoardListProps["onSave"] }) {
  /** Open, and whether it was opened from the keyboard (focus then goes to the day grid). */
  const [open, setOpen] = useState<{ keyboard: boolean } | null>(null);
  const ref = useRef<HTMLButtonElement>(null);
  const status = card.dueOn && !card.done ? dueStatus(dueOnToIso(card.dueOn), { done: card.done }) : null;
  const content = status ? (
    <DueTag state={status.state} text={status.text} />
  ) : card.dueOn ? (
    // A done card: the day only, without a due warning.
    <span className="bb-muted inline-flex items-center gap-1.5 whitespace-nowrap">
      <Calendar className="bb-ico" aria-hidden />
      {formatShortDate(dueOnToIso(card.dueOn))}
    </span>
  ) : (
    <span className="bb-muted inline-flex items-center gap-1.5 whitespace-nowrap">
      {editable ? <Calendar className="bb-ico" aria-hidden /> : null}
      {editable ? "Set date" : "None"}
    </span>
  );
  if (!editable) return content;
  const day = card.dueOn ? formatDayKey(card.dueOn) : "none";
  return (
    <>
      <button
        ref={ref}
        type="button"
        className={CELL}
        aria-haspopup="dialog"
        aria-expanded={open !== null}
        aria-label={`Due date of ${card.ref}: ${day}${status?.state === "overdue" ? ", overdue" : ""}. Change`}
        onClick={(event: MouseEvent<HTMLButtonElement>) => setOpen((o) => (o ? null : { keyboard: event.detail === 0 }))}
      >
        {content}
      </button>
      {open ? (
        <DateCalendar
          anchorRef={ref}
          value={card.dueOn ?? ""}
          min={card.startOn ?? undefined}
          today={dhakaDayKey(Date.now())}
          focusGrid={open.keyboard}
          clearable
          onSelect={(next) => {
            if ((card.dueOn ?? "") !== next) onSave(card, { dueOn: next || null });
          }}
          onClose={(returnFocus) => {
            setOpen(null);
            if (returnFocus) ref.current?.focus();
          }}
        />
      ) : null}
    </>
  );
}

function RowMenu({
  card,
  board,
  canEdit,
  onOpen,
  onMove,
  onCopyPrompt,
}: {
  card: CardSummary;
  board: Board;
  canEdit: boolean;
  onOpen: (cardId: string) => void;
  onMove: BoardListProps["onMove"];
  onCopyPrompt?: (cardId: string) => void;
}) {
  const items: MenuEntry[] = [
    { id: "open", label: "Open card", icon: Maximize2, onSelect: () => onOpen(card.id) },
    ...(onCopyPrompt ? [{ id: "copy-prompt", label: "Copy as prompt", icon: Copy, onSelect: () => onCopyPrompt(card.id) }] : []),
    ...(canEdit && board.lanes.length > 1
      ? [
          { kind: "group" as const, id: "move", label: "Move to" },
          ...board.lanes.map((l) => ({
            id: `move-${l.id}`,
            kind: "radio" as const,
            label: l.name,
            checked: l.id === card.laneId,
            onSelect: () => {
              if (l.id !== card.laneId) onMove(card, l.id);
            },
          })),
        ]
      : []),
  ];
  return (
    <span className="flex justify-end">
      <Menu label={`Actions for ${card.ref}`} align="end" items={items} trigger={<IconButton label={`More for ${card.ref}`} tooltip="More" icon={Ellipsis} size="sm" />} />
    </span>
  );
}

/** Foot of a lane's group while more of its cards are on the server. */
function LoadMoreRow({ laneName, left, onLoad }: { laneName: string; left: number; onLoad: () => void | Promise<void> }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const run = async () => {
    setBusy(true);
    setError(null);
    try {
      await onLoad();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load more cards.");
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="flex items-center gap-2">
      <Button variant="secondary" size="sm" busy={busy} busyLabel="Loading..." onClick={() => void run()}>
        {error ? "Retry" : `Load more in ${laneName} (${left} left)`}
      </Button>
      {error ? (
        <span className="bb-field__error" role="alert">
          {error}
        </span>
      ) : null}
    </div>
  );
}

/** "Add card" at the foot of a lane's group: a one-line title box. Enter adds and keeps the box open for the next. */
function AddCardRow({ laneName, onAdd }: { laneName: string; onAdd: (title: string) => Promise<void> }) {
  const [adding, setAdding] = useState(false);
  const [draft, setDraft] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const errorId = useId();

  const stop = () => {
    setAdding(false);
    setDraft("");
    setError(null);
    window.setTimeout(() => buttonRef.current?.focus(), 0);
  };

  const submit = async (event?: FormEvent) => {
    event?.preventDefault();
    const title = draft.trim();
    if (saving) return;
    if (!title) {
      setError("Type a title for the card.");
      return;
    }
    setSaving(true);
    try {
      await onAdd(title);
      setDraft("");
      setError(null);
      inputRef.current?.focus();
    } catch (err) {
      setError(err instanceof Error && err.message ? err.message : "Card not added. Check your connection and try again.");
    } finally {
      setSaving(false);
    }
  };

  if (!adding) {
    return (
      <button
        ref={buttonRef}
        type="button"
        className="bb-gtable__add focus-visible:shadow-focus"
        aria-label={`Add card to ${laneName}`}
        onClick={() => {
          setAdding(true);
          window.setTimeout(() => inputRef.current?.focus(), 0);
        }}
      >
        <Plus className="bb-ico" aria-hidden />
        Add card
      </button>
    );
  }
  return (
    <form className="flex flex-col gap-1.5 py-1" onSubmit={submit}>
      <span className="flex flex-wrap items-center gap-2">
        <span className="bb-control min-w-[14rem] flex-1">
          <input
            ref={inputRef}
            className={cx("bb-input", error && "bb-input--error")}
            aria-label={`Title of the new card in ${laneName}`}
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? errorId : undefined}
            placeholder="What needs doing?"
            maxLength={200}
            value={draft}
            disabled={saving}
            onChange={(e) => {
              setDraft(e.target.value);
              if (error && e.target.value.trim()) setError(null);
            }}
            onKeyDown={(e) => {
              if (e.key === "Escape") {
                e.preventDefault();
                stop();
              }
            }}
          />
        </span>
        <Button type="submit" size="sm" icon={Plus} busy={saving} busyLabel="Adding...">
          Add card
        </Button>
        <Button variant="ghost" size="sm" onClick={stop}>
          Cancel
        </Button>
      </span>
      {error ? (
        <span id={errorId} className="bb-field__error" role="alert">
          <CircleAlert className="bb-ico" aria-hidden />
          {error}
        </span>
      ) : null}
    </form>
  );
}
