"use client";

import { useState } from "react";
import { Archive, RotateCcw, SearchX } from "lucide-react";
import type { Board, CardSummary } from "@big-brain/types";
import { formatDateTime, formatRelative } from "@big-brain/shared";
import { Avatar, Button, EmptyState, Table, type TableColumn } from "@big-brain/ui";
import { PageError } from "@/shell/states";
import type { ResourceResult } from "@/shared/data/use-resource";
import { priorityLabel } from "../lib/priority";
import { PriorityDot } from "./priority-dot";

export interface ArchivedCardsProps {
  board: Board;
  /** The board's archived cards, from `api.projects.archivedCards`. */
  cards: ResourceResult<CardSummary[]>;
  /** The cards the board's filters leave, among the archived ones. */
  matches: (card: CardSummary) => boolean;
  filtering: boolean;
  canEdit: boolean;
  onOpen: (cardId: string) => void;
  /** Puts the card back on the board; resolves once it is back. */
  onRestore: (card: CardSummary) => Promise<void>;
}

/**
 * The board's archived cards, newest archived first. A row opens the card (read only, with Restore card);
 * Restore puts it back at the end of its lane. Nothing is deleted.
 */
export function ArchivedCards({ board, cards, matches, filtering, canEdit, onOpen, onRestore }: ArchivedCardsProps) {
  const [restoring, setRestoring] = useState<string | null>(null);
  const rows = cards.status === "ready" ? cards.data.filter(matches) : [];
  const laneName = (id: string) => board.lanes.find((l) => l.id === id)?.name ?? "A removed lane";

  const restore = async (card: CardSummary) => {
    setRestoring(card.id);
    try {
      await onRestore(card);
    } finally {
      setRestoring(null);
    }
  };

  const columns: TableColumn<CardSummary>[] = [
    {
      id: "card",
      header: "Card",
      sortValue: (c) => c.title.toLowerCase(),
      cell: (c) => (
        <span className="flex min-w-[14rem] flex-col gap-0.5">
          <span className="text-text">{c.title}</span>
          <span className="bb-muted type-meta bb-mono">{c.ref}</span>
        </span>
      ),
    },
    { id: "lane", header: "Lane", sortValue: (c) => laneName(c.laneId), cell: (c) => <span className="whitespace-nowrap">{laneName(c.laneId)}</span> },
    {
      id: "priority",
      header: "Priority",
      sortValue: (c) => ["low", "medium", "high"].indexOf(c.priority),
      cell: (c) => (
        <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
          <PriorityDot priority={c.priority} />
          {priorityLabel(c.priority)}
        </span>
      ),
    },
    {
      id: "assignees",
      header: "Assignees",
      cell: (c) =>
        c.assignees.length === 0 ? (
          <span className="bb-muted">Nobody</span>
        ) : (
          <span className="inline-flex items-center gap-1" title={c.assignees.map((a) => a.name).join(", ")}>
            {c.assignees.slice(0, 3).map((a) => (
              <Avatar key={a.id} name={a.name} color={a.role.color} src={a.avatarUrl} size="sm" />
            ))}
            <span className="bb-sr">{c.assignees.map((a) => a.name).join(", ")}</span>
          </span>
        ),
    },
    {
      id: "archived",
      header: "Archived",
      sortValue: (c) => c.archivedAt ?? "",
      firstSortDirection: "descending",
      cell: (c) =>
        c.archivedAt ? (
          <time dateTime={c.archivedAt} title={formatDateTime(c.archivedAt)} className="whitespace-nowrap">
            {formatRelative(c.archivedAt)}
          </time>
        ) : null,
    },
    ...(canEdit
      ? [
          {
            id: "restore",
            header: "Restore",
            hideHeader: true,
            width: "120px",
            cell: (c: CardSummary) => (
              <span className="flex justify-end">
                <Button size="sm" variant="secondary" icon={RotateCcw} busy={restoring === c.id} busyLabel="Restoring..." aria-label={`Restore ${c.ref} ${c.title}`} onClick={() => void restore(c)}>
                  Restore
                </Button>
              </span>
            ),
          },
        ]
      : []),
  ];

  if (cards.status === "error") return <PageError error={cards.error} onRetry={cards.reload} title="Could not load the archived cards" />;

  const count = cards.status === "ready" ? cards.data.length : 0;
  return (
    <Table
      caption="Archived cards"
      title="Archived cards"
      titleMeta={cards.status === "ready" ? (filtering ? `${rows.length} of ${count} match the filters` : `${count} ${count === 1 ? "card" : "cards"}`) : undefined}
      meta={cards.status === "ready" ? `${rows.length} ${rows.length === 1 ? "card" : "cards"} · newest archived first` : undefined}
      columns={columns}
      rows={rows}
      getRowId={(c) => c.id}
      defaultSort={{ columnId: "archived", direction: "descending" }}
      onRowClick={(c) => onOpen(c.id)}
      status={cards.status === "loading" ? "loading" : "ready"}
      empty={
        filtering && count > 0 ? (
          <EmptyState icon={SearchX} title="No archived cards match these filters">
            Clear the filters to see every archived card.
          </EmptyState>
        ) : (
          <EmptyState icon={Archive} title="No archived cards">
            Archived cards show here, newest first, so they can be restored. Nothing is ever deleted.
          </EmptyState>
        )
      }
    />
  );
}
