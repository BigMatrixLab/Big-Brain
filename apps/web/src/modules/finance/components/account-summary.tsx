"use client";

import { Banknote, Clock, FolderKanban, Wallet } from "lucide-react";
import type { ExpenseAccountRow } from "@big-brain/types";
import { formatTaka } from "@big-brain/shared";
import { MiniRanks, MiniSplit, StatCard, StatusTag, type MiniRank, type TableColumn } from "@big-brain/ui";
import { useFui } from "./request-stats";
import { PersonLink } from "@/shared/people/person-link";

/*
 * Pieces shared by My account and the Superadmin Accounts tab. An expense account is the
 * money owed to a person for approved requests: total = approved + paid, due = approved
 * and not paid yet. It is never part of salary.
 */

export interface AccountFigures {
  totalPoisha: number;
  paidPoisha: number;
  duePoisha: number;
}

/** Sums the rows shown, so a filtered table and its totals always agree. */
export function sumAccountRows(rows: readonly ExpenseAccountRow[]): AccountFigures {
  return rows.reduce((t, r) => ({ totalPoisha: t.totalPoisha + r.totalPoisha, paidPoisha: t.paidPoisha + r.paidPoisha, duePoisha: t.duePoisha + r.duePoisha }), { totalPoisha: 0, paidPoisha: 0, duePoisha: 0 });
}

/** Approved and paid requests per project, largest first: "Scriptor 3". */
function requestsByProject(rows: readonly ExpenseAccountRow[]): MiniRank[] {
  const map = new Map<string, MiniRank>();
  for (const r of rows) {
    const id = r.project?.id ?? "other";
    const row = map.get(id) ?? { id, label: r.project?.name ?? "Other", value: 0 };
    row.value += r.requests;
    map.set(id, row);
  }
  return [...map.values()];
}

/** Members still owed money, per project. */
function membersDueByProject(rows: readonly ExpenseAccountRow[]): MiniRank[] {
  return requestsByProject(rows.filter((r) => r.duePoisha > 0).map((r) => ({ ...r, requests: 1 })));
}

/**
 * Total, Paid and Due as three cards. In FUI each card also gets a tiny chart, as on the Dashboard:
 * requests by project, the paid and due split, and who is still owed money. Standard keeps the plain cards.
 */
export function AccountStats({
  figures,
  label,
  rows,
  withPerson = false,
}: {
  figures: AccountFigures | null;
  label: string;
  /** The rows the figures add up, for the FUI charts. */
  rows?: readonly ExpenseAccountRow[];
  /** The rows list everyone, so Due can rank members waiting by project. */
  withPerson?: boolean;
}) {
  const fui = useFui();
  if (!figures) {
    return (
      <section aria-label={label} className="grid grid-cols-1 gap-3 sm:grid-cols-3 sm:gap-4">
        <StatCard label="Total" value="" loading icon={Wallet} />
        <StatCard label="Paid" value="" loading icon={Banknote} />
        <StatCard label="Due" value="" loading icon={Clock} />
      </section>
    );
  }
  const paidPct = figures.totalPoisha > 0 ? Math.round((figures.paidPoisha * 100) / figures.totalPoisha) : 0;
  const projects = fui && rows ? requestsByProject(rows) : [];
  const waiting = fui && rows && withPerson ? membersDueByProject(rows) : [];
  // FUI: money figures are wide, so the note goes under the figure instead of beside it.
  const stack = fui ? "bb-stat--stack" : undefined;
  return (
    <section aria-label={label} className="grid grid-cols-1 gap-3 sm:grid-cols-3 sm:gap-4">
      <StatCard
        label="Total"
        icon={Wallet}
        tone="accent"
        value={formatTaka(figures.totalPoisha)}
        tabular
        className={stack}
        footer={<span className="bb-muted">Approved and paid requests</span>}
        chart={projects.length > 0 ? <MiniRanks rows={projects} colorBy="category" label="Approved and paid requests by project" /> : null}
      />
      <StatCard
        label="Paid"
        icon={Banknote}
        tone="success"
        value={formatTaka(figures.paidPoisha)}
        tabular
        className={stack}
        // FUI draws the paid and due split as a chart instead of the progress bar.
        progress={fui ? undefined : paidPct}
        footer={<span className="bb-muted">{paidPct}% of the total</span>}
        chart={
          fui && figures.totalPoisha > 0 ? (
            <MiniSplit
              legend={false}
              label={`${paidPct}% paid, ${100 - paidPct}% due`}
              parts={[
                { id: "paid", label: "Paid", value: figures.paidPoisha, tone: "success" },
                { id: "due", label: "Due", value: figures.duePoisha, tone: "attention" },
              ]}
            />
          ) : null
        }
      />
      <StatCard
        label="Due"
        icon={Clock}
        tone={figures.duePoisha > 0 ? "attention" : "muted"}
        value={formatTaka(figures.duePoisha)}
        tabular
        className={stack}
        chart={waiting.length > 0 ? <MiniRanks rows={waiting} tone="attention" label="Members waiting for payment, by project" /> : null}
        footer={
          figures.duePoisha > 0 ? (
            <StatusTag tone="amber" icon={Clock}>
              Approved, not paid yet
            </StatusTag>
          ) : (
            <span className="bb-muted">Nothing waiting for payment</span>
          )
        }
      />
    </section>
  );
}

function projectCell(row: ExpenseAccountRow) {
  return (
    <span className="flex items-center gap-2 whitespace-nowrap">
      <FolderKanban className="bb-ico text-text-muted fui:hidden" aria-hidden />
      {row.project ? row.project.name : <span className="bb-muted">Other (not a project)</span>}
    </span>
  );
}

/** Project first (rows come sorted by project), then the person when the table lists everyone. */
export function accountColumns(withPerson: boolean): TableColumn<ExpenseAccountRow>[] {
  const columns: TableColumn<ExpenseAccountRow>[] = [
    { id: "project", header: "Project", sortValue: (r) => (r.project ? r.project.name.toLowerCase() : "￿"), firstSortDirection: "ascending", cell: projectCell },
  ];
  if (withPerson) {
    columns.push({
      id: "person",
      header: "Member",
      sortValue: (r) => r.person.name.toLowerCase(),
      firstSortDirection: "ascending",
      cell: (r) => (
        <span className="flex flex-col whitespace-nowrap">
          <PersonLink person={r.person} colored />
          <span className="bb-muted type-meta">{r.person.role.name}</span>
        </span>
      ),
    });
  }
  columns.push(
    { id: "requests", header: "Requests", numeric: true, sortValue: (r) => r.requests, cell: (r) => r.requests },
    { id: "total", header: "Total", numeric: true, sortValue: (r) => r.totalPoisha, cell: (r) => formatTaka(r.totalPoisha) },
    { id: "paid", header: "Paid", numeric: true, sortValue: (r) => r.paidPoisha, cell: (r) => <span className={r.paidPoisha > 0 ? "fui:text-success" : "fui:text-text-muted"}>{formatTaka(r.paidPoisha)}</span> },
    {
      id: "due",
      header: "Due",
      numeric: true,
      sortValue: (r) => r.duePoisha,
      cell: (r) => (r.duePoisha > 0 ? <span className="font-semibold text-text fui:font-normal fui:text-attention">{formatTaka(r.duePoisha)}</span> : <span className="bb-muted">{formatTaka(0)}</span>),
    },
  );
  return columns;
}

/** The totals under an account table, for the rows shown. FUI uses the portfolio's tiles; Standard keeps one line. */
export function AccountTotalsBar({ figures }: { figures: AccountFigures }) {
  const fui = useFui();
  if (fui) {
    const paidPct = figures.totalPoisha > 0 ? Math.round((figures.paidPoisha * 100) / figures.totalPoisha) : 0;
    return (
      <dl className="bb-tabletotals" aria-label="Totals for the rows shown">
        <div>
          <dt>Total</dt>
          <dd>{formatTaka(figures.totalPoisha)}</dd>
        </div>
        <div>
          <dt>Paid</dt>
          <dd>{formatTaka(figures.paidPoisha)}</dd>
        </div>
        <div className="is-total">
          <dt>Due</dt>
          <dd>{formatTaka(figures.duePoisha)}</dd>
        </div>
        <div>
          <dt>Paid share</dt>
          <dd>{paidPct}%</dd>
        </div>
      </dl>
    );
  }
  return (
    <div className="flex flex-wrap items-center justify-end gap-x-6 gap-y-1 type-ui" role="group" aria-label="Totals for the rows shown">
      <span>
        <span className="bb-muted">Total </span>
        <span className="bb-mono">{formatTaka(figures.totalPoisha)}</span>
      </span>
      <span>
        <span className="bb-muted">Paid </span>
        <span className="bb-mono">{formatTaka(figures.paidPoisha)}</span>
      </span>
      <span>
        <span className="bb-muted">Due </span>
        <span className="bb-mono font-semibold">{formatTaka(figures.duePoisha)}</span>
      </span>
    </div>
  );
}
