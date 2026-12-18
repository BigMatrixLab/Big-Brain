"use client";

import { useRef, useState, type MouseEvent } from "react";
import { Calendar, Ellipsis, Maximize2, UserPlus } from "lucide-react";
import type { FundOpportunity, FundOpportunityStage, Person } from "@big-brain/types";
import { dhakaDayKey, formatDayKey, formatMoney, formatMoneyTotals, FUND_OPPORTUNITY_TYPE_LABEL, FUND_STAGE_LABEL, sumByCurrency } from "@big-brain/shared";
import { Avatar, DateCalendar, GroupedTable, IconButton, Menu, StatusTag, type GroupedTableColumn, type GroupedTableGroup, type GroupedTableTone, type MenuEntry } from "@big-brain/ui";
import type { Lanes } from "../lib/tracker-view";
import { laneTotal } from "../lib/tracker-view";
import { DateCell, entityName, STAGE_ICON, STAGE_TONE } from "./tracker-views";

/** What a cell can change in place. */
export type CallEdit = { ownerId: string } | { assigneeIds: string[] } | { closesOn: string };

export interface TrackerListProps {
  lanes: Lanes;
  /** Stages in the order this person arranged the board's lanes. */
  order: readonly FundOpportunityStage[];
  loading: boolean;
  today: string;
  /** Active people, for the owner and team pickers. Empty while they load. */
  people: readonly Person[];
  onOpen: (id: string) => void;
  onEdit: (card: FundOpportunity, edit: CallEdit) => void;
  onMove: (card: FundOpportunity, stage: FundOpportunityStage) => void;
}

const CELL = "bb-gtable__cell focus-visible:shadow-focus";
/** Each stage's colour, as on its StatusTag (STAGE_TONE); Found, grey on its tag, gets the first lane colour. */
const GROUP_TONE: Record<FundOpportunityStage, GroupedTableTone> = { found: "lane-1", applying: "amber", applied: "signal", approved: "done", rejected: "red" };
/** Decided calls start closed: the list is for what is still in play. */
const CLOSED_AT_START: Partial<Record<FundOpportunityStage, boolean>> = { approved: true, rejected: true };

/**
 * The Fund tracker as a list: a group per stage, a row per call. A click on a row opens the call;
 * a click on its owner, team or deadline edits that in place.
 */
export function TrackerList({ lanes, order, loading, today, people, onOpen, onEdit, onMove }: TrackerListProps) {
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});
  const closed = Object.fromEntries(order.map((s) => [s, collapsed[s] ?? CLOSED_AT_START[s] ?? false]));
  const sorted = [...people].sort((a, b) => a.name.localeCompare(b.name));
  const count = order.reduce((n, s) => n + lanes[s].length, 0);
  const total = formatMoneyTotals(sumByCurrency(order.flatMap((s) => lanes[s]), (c) => c.amountPoisha, (c) => c.currency));

  const columns: GroupedTableColumn<FundOpportunity>[] = [
    {
      id: "call",
      header: "Call",
      cell: (c) => (
        <span className="bb-cardcell flex min-w-[14rem] flex-col gap-0.5">
          <span className="bb-cardcell__title">{c.title}</span>
          <span className="bb-cardcell__meta bb-muted type-meta">{c.funder}</span>
        </span>
      ),
    },
    {
      id: "type",
      header: "Type and entity",
      cell: (c) => (
        <span className="flex flex-col whitespace-nowrap">
          <span>{FUND_OPPORTUNITY_TYPE_LABEL[c.type]}</span>
          <span className="bb-muted type-meta">{entityName(c)}</span>
        </span>
      ),
    },
    { id: "amount", header: "Expected", numeric: true, cell: (c) => formatMoney(c.amountPoisha, c.currency) },
    { id: "date", header: "Deadline or decision", cell: (c) => <DeadlineCell card={c} today={today} onEdit={onEdit} /> },
    { id: "owner", header: "Owner", cell: (c) => <OwnerCell card={c} people={sorted} onEdit={onEdit} /> },
    { id: "team", header: "Team", cell: (c) => <TeamCell card={c} people={sorted} onEdit={onEdit} /> },
    { id: "actions", header: "Actions", hideHeader: true, width: "48px", cell: (c) => <RowMenu card={c} order={order} onOpen={onOpen} onMove={onMove} /> },
  ];

  const groups: GroupedTableGroup<FundOpportunity>[] = order.map((stage) => ({
    id: stage,
    name: FUND_STAGE_LABEL[stage],
    tone: GROUP_TONE[stage],
    label: (
      <StatusTag tone={STAGE_TONE[stage]} icon={STAGE_ICON[stage]}>
        {FUND_STAGE_LABEL[stage]}
      </StatusTag>
    ),
    rows: lanes[stage],
    meta: laneTotal(lanes[stage]) || undefined,
    empty: <span className="bb-muted">No calls in {FUND_STAGE_LABEL[stage]}.</span>,
  }));

  return (
    <GroupedTable
      caption="Funding calls"
      title="Funding calls"
      titleMeta={loading ? undefined : `${count} ${count === 1 ? "call" : "calls"} · ${total || formatMoneyTotals([["BDT", 0]])} expected`}
      columns={columns}
      groups={groups}
      countNoun={["call", "calls"]}
      getRowId={(c) => c.id}
      onRowClick={(c) => onOpen(c.id)}
      status={loading ? "loading" : "ready"}
      collapsed={closed}
      onCollapsedChange={(id, value) => setCollapsed((c) => ({ ...c, [id]: value }))}
    />
  );
}

function OwnerCell({ card, people, onEdit }: { card: FundOpportunity; people: readonly Person[]; onEdit: TrackerListProps["onEdit"] }) {
  const owner = card.owner;
  // The current owner stays in the list even when deactivated, so the menu shows who it is.
  const offered = owner && !people.some((p) => p.id === owner.id) ? [owner, ...people] : people;
  const items: MenuEntry[] = [
    ...offered.map((p) => ({
      id: p.id,
      kind: "radio" as const,
      label: p.name,
      description: p.role.name,
      leading: <Avatar name={p.name} src={p.avatarUrl} color={p.role.color} size="sm" />,
      checked: owner?.id === p.id,
      onSelect: () => {
        if (owner?.id !== p.id) onEdit(card, { ownerId: p.id });
      },
    })),
    { kind: "separator", id: "sep" },
    { id: "none", kind: "radio", label: "No owner", checked: owner === null, onSelect: () => owner && onEdit(card, { ownerId: "" }) },
  ];
  return (
    <Menu
      label={`Owner of ${card.title}`}
      searchPlaceholder="Search people"
      emptyText={people.length ? "Nobody matches" : "Loading people..."}
      items={items}
      trigger={
        <button type="button" className={CELL} aria-label={`Owner of ${card.title}: ${owner?.name ?? "nobody"}. Change`}>
          {owner ? (
            <span className="inline-flex items-center gap-2 whitespace-nowrap">
              <Avatar name={owner.name} color={owner.role.color} src={owner.avatarUrl} size="sm" aria-hidden />
              {owner.name}
            </span>
          ) : (
            <span className="bb-muted inline-flex items-center gap-1.5 whitespace-nowrap">
              <UserPlus className="bb-ico" aria-hidden />
              Set owner
            </span>
          )}
        </button>
      }
    />
  );
}

function TeamCell({ card, people, onEdit }: { card: FundOpportunity; people: readonly Person[]; onEdit: TrackerListProps["onEdit"] }) {
  const ids = card.assignees.map((p) => p.id);
  const who = card.assignees.map((p) => p.name).join(", ");
  const offered = people.filter((p) => p.id !== card.owner?.id);
  // People already on the call stay offered (to take them off) even when they are no longer active.
  const missing = card.assignees.filter((a) => !offered.some((p) => p.id === a.id));
  return (
    <Menu
      label={`Team on ${card.title}`}
      searchPlaceholder="Search people"
      emptyText={people.length ? "Nobody matches" : "Loading people..."}
      items={[...missing, ...offered].map((p) => ({
        id: p.id,
        kind: "checkbox" as const,
        label: p.name,
        description: p.role.name,
        leading: <Avatar name={p.name} src={p.avatarUrl} color={p.role.color} size="sm" />,
        checked: ids.includes(p.id),
        onSelect: () => onEdit(card, { assigneeIds: ids.includes(p.id) ? ids.filter((x) => x !== p.id) : [...ids, p.id] }),
      }))}
      trigger={
        <button type="button" className={CELL} title={who || undefined} aria-label={`Team on ${card.title}: ${who || "nobody"}. Change`}>
          {card.assignees.length === 0 ? (
            <span className="bb-muted inline-flex items-center gap-1.5 whitespace-nowrap">
              <UserPlus className="bb-ico" aria-hidden />
              Add people
            </span>
          ) : (
            <span className="bb-avatars relative inline-flex items-center">
              {card.assignees.slice(0, 3).map((p) => (
                <Avatar key={p.id} name={p.name} color={p.role.color} src={p.avatarUrl} size="sm" aria-hidden />
              ))}
              {card.assignees.length > 3 ? <span className="bb-muted type-meta ml-1">+{card.assignees.length - 3}</span> : null}
            </span>
          )}
        </button>
      }
    />
  );
}

/** Open calls (Found, Applying) change their deadline here; the rest show their applied date or decision. */
function DeadlineCell({ card, today, onEdit }: { card: FundOpportunity; today: string; onEdit: TrackerListProps["onEdit"] }) {
  const [open, setOpen] = useState<{ keyboard: boolean } | null>(null);
  const ref = useRef<HTMLButtonElement>(null);
  if (card.stage !== "found" && card.stage !== "applying") return <DateCell c={card} today={today} />;
  return (
    <>
      <button
        ref={ref}
        type="button"
        className={CELL}
        aria-haspopup="dialog"
        aria-expanded={open !== null}
        aria-label={`Deadline of ${card.title}: ${card.closesOn ? formatDayKey(card.closesOn) : "none"}. Change`}
        onClick={(event: MouseEvent<HTMLButtonElement>) => setOpen((o) => (o ? null : { keyboard: event.detail === 0 }))}
      >
        {card.closesOn ? (
          <DateCell c={card} today={today} />
        ) : (
          <span className="bb-muted inline-flex items-center gap-1.5 whitespace-nowrap">
            <Calendar className="bb-ico" aria-hidden />
            Set deadline
          </span>
        )}
      </button>
      {open ? (
        <DateCalendar
          anchorRef={ref}
          value={card.closesOn ?? ""}
          today={dhakaDayKey(Date.now())}
          focusGrid={open.keyboard}
          clearable
          onSelect={(next) => {
            if ((card.closesOn ?? "") !== next) onEdit(card, { closesOn: next });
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
  order,
  onOpen,
  onMove,
}: {
  card: FundOpportunity;
  order: readonly FundOpportunityStage[];
  onOpen: (id: string) => void;
  onMove: TrackerListProps["onMove"];
}) {
  const items: MenuEntry[] = [
    { id: "open", label: "Open call", icon: Maximize2, onSelect: () => onOpen(card.id) },
    // An approved call's fund is open in Finance: it does not move from here.
    ...(card.stage === "approved"
      ? []
      : [
          { kind: "group" as const, id: "move", label: "Move to" },
          ...order.map((s) => ({
            id: `move-${s}`,
            kind: "radio" as const,
            label: FUND_STAGE_LABEL[s],
            checked: s === card.stage,
            onSelect: () => {
              if (s !== card.stage) onMove(card, s);
            },
          })),
        ]),
  ];
  return (
    <span className="flex justify-end">
      <Menu label={`Actions for ${card.title}`} align="end" items={items} trigger={<IconButton label={`More for ${card.title}`} tooltip="More" icon={Ellipsis} size="sm" />} />
    </span>
  );
}
