"use client";

import { Banknote, Clock, FolderKanban, Wallet } from "lucide-react";
import type { ExpenseAccountRow } from "@big-brain/types";
import { formatTaka } from "@big-brain/shared";
import { RoleName, StatCard, StatusTag, type TableColumn } from "@big-brain/ui";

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

/** Total, Paid and Due as three cards. */
export function AccountStats({ figures, label }: { figures: AccountFigures | null; label: string }) {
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
  return (
    <section aria-label={label} className="grid grid-cols-1 gap-3 sm:grid-cols-3 sm:gap-4">
      <StatCard label="Total" icon={Wallet} tone="accent" value={formatTaka(figures.totalPoisha)} tabular footer={<span className="bb-muted">Approved and paid requests</span>} />
      <StatCard label="Paid" icon={Banknote} tone="success" value={formatTaka(figures.paidPoisha)} tabular progress={paidPct} footer={<span className="bb-muted">{paidPct}% of the total</span>} />
      <StatCard
        label="Due"
        icon={Clock}
        tone={figures.duePoisha > 0 ? "attention" : "muted"}
        value={formatTaka(figures.duePoisha)}
        tabular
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
      <FolderKanban className="bb-ico text-text-muted" aria-hidden />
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
          <RoleName name={r.person.name} color={r.person.role.color} />
          <span className="bb-muted type-meta">{r.person.role.name}</span>
        </span>
      ),
    });
  }
  columns.push(
    { id: "requests", header: "Requests", numeric: true, sortValue: (r) => r.requests, cell: (r) => r.requests },
    { id: "total", header: "Total", numeric: true, sortValue: (r) => r.totalPoisha, cell: (r) => formatTaka(r.totalPoisha) },
    { id: "paid", header: "Paid", numeric: true, sortValue: (r) => r.paidPoisha, cell: (r) => formatTaka(r.paidPoisha) },
    {
      id: "due",
      header: "Due",
      numeric: true,
      sortValue: (r) => r.duePoisha,
      cell: (r) => (r.duePoisha > 0 ? <span className="font-semibold text-text">{formatTaka(r.duePoisha)}</span> : <span className="bb-muted">{formatTaka(0)}</span>),
    },
  );
  return columns;
}

/** The totals line under an account table, for the rows shown. */
export function AccountTotalsBar({ figures }: { figures: AccountFigures }) {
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
