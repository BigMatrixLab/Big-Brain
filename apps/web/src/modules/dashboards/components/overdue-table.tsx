"use client";

import { useRouter } from "next/navigation";
import { CircleCheck } from "lucide-react";
import type { DashboardCard } from "@big-brain/types";
import { AvatarStack, EmptyState, Table, type TableColumn } from "@big-brain/ui";
import { routes } from "@/shared/nav/routes";
import { DueTag, LaneTag } from "../components/pieces";
import Link from "next/link";

export function OverdueTable({ cards, scope, now }: { cards: DashboardCard[]; scope: string; now: number }) {
  const router = useRouter();
  const columns: TableColumn<DashboardCard>[] = [
    {
      id: "card",
      header: "Card",
      sortValue: (c) => c.title,
      // One cell for the card: its title, then the reference and project on a meta line.
      cell: (c) => (
        <span className="bb-cardcell flex min-w-0 flex-col gap-0.5">
          <Link href={routes.board(c.project.id, c.ref)} className="bb-cardcell__title bb-link font-semibold">
            {c.title}
          </Link>
          <span className="bb-cardcell__meta bb-muted type-meta">
            <span className="bb-cardcell__ref bb-mono">{c.ref}</span>
            <span aria-hidden> · </span>
            <span className="bb-sr">, </span>
            {c.project.name}
          </span>
        </span>
      ),
    },
    // The card's lane, as a tag in the same style as Due.
    { id: "lane", header: "Status", sortValue: (c) => c.laneName, cell: (c) => <LaneTag name={c.laneName} /> },
    {
      id: "assignees",
      header: "Assigned to",
      cell: (c) =>
        c.assignees.length === 0 ? (
          <span className="bb-muted">Nobody</span>
        ) : (
          <AvatarStack people={c.assignees.map((a) => ({ id: a.id, name: a.name, color: a.role.color, src: a.avatarUrl }))} size="sm" max={3} noun="people" />
        ),
    },
    {
      id: "due",
      header: "Due",
      sortValue: (c) => (c.dueAt ? Date.parse(c.dueAt) : 0),
      firstSortDirection: "ascending",
      cell: (c) => (c.dueAt ? <DueTag dueAt={c.dueAt} now={now} /> : null),
    },
  ];
  return (
    <Table
      caption={`Overdue cards in ${scope}, most overdue first`}
      columns={columns}
      rows={cards}
      meta={`${cards.length} ${cards.length === 1 ? "card" : "cards"} overdue · ${scope}`}
      title="Overdue cards"
      titleMeta={`${cards.length} ${cards.length === 1 ? "card" : "cards"}`}
      getRowId={(c) => c.id}
      defaultSort={{ columnId: "due", direction: "ascending" }}
      onRowClick={(c) => router.push(routes.board(c.project.id, c.ref))}
      empty={
        <EmptyState icon={CircleCheck} tone="success" title="No overdue cards">
          Every open card in {scope} is on time.
        </EmptyState>
      }
    />
  );
}
