"use client";

import { Banknote, CircleCheck, Clock, Hourglass, ReceiptText, Wallet } from "lucide-react";
import type { ExpenseRequest, ExpenseRequestStatus, FinanceEntityFilter } from "@big-brain/types";
import { dhakaDayKey, formatShortDate, formatTaka } from "@big-brain/shared";
import { MiniBars, MiniRanks, StatCard, StatusTag, type MiniBar, type MiniRank } from "@big-brain/ui";
import { useAppearance } from "@/shared/theme/theme-provider";
import { monthOf, monthShort } from "../lib/finance-view";

/*
 * FUI-only KPI rows for the Expense requests tabs, built like the Dashboard's:
 * a headline figure, a short note beside it and a tiny chart under it.
 * Standard does not render them (see useFui).
 */

/** True while the FUI theme is on. The KPI rows and card charts on this page are FUI only. */
export function useFui(): boolean {
  return useAppearance().theme === "fui";
}

/** "Company and Lab", "Company" or "Lab", for the FUI sub header lines. */
export function scopeName(entity: FinanceEntityFilter): string {
  return entity === "all" ? "Company and Lab" : entity === "lab" ? "Lab" : "Company";
}

export function plural(n: number, one: string, many = `${one}s`): string {
  return `${n} ${n === 1 ? one : many}`;
}

const KPI_GRID = "grid grid-cols-1 gap-3 sm:grid-cols-2 sm:gap-4 xl:grid-cols-4";

const STATUS_RANKS: { id: ExpenseRequestStatus; label: string; tone: MiniRank["tone"] }[] = [
  { id: "pending", label: "Pending", tone: "attention" },
  { id: "approved", label: "Approved", tone: "accent" },
  { id: "paid", label: "Paid", tone: "success" },
  { id: "rejected", label: "Rejected", tone: "danger" },
];

function sum(rows: readonly ExpenseRequest[]): number {
  return rows.reduce((t, r) => t + r.amountPoisha, 0);
}

function byStatus(rows: readonly ExpenseRequest[], status: ExpenseRequestStatus): ExpenseRequest[] {
  return rows.filter((r) => r.status === status);
}

/** The last `n` months up to this one (Dhaka time), oldest first. */
function lastMonths(n: number, now = Date.now()): string[] {
  const [y = 2026, m = 1] = monthOf(dhakaDayKey(now)).split("-").map(Number);
  return Array.from({ length: n }, (_, i) => {
    const d = new Date(Date.UTC(y, m - 1 - (n - 1 - i), 1));
    return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
  });
}

/** Amount per month for the last six months, by the date `dayOf` picks. */
function monthlyBars(rows: readonly ExpenseRequest[], dayOf: (r: ExpenseRequest) => string | null, tone?: MiniBar["tone"]): MiniBar[] {
  return lastMonths(6).map((month) => ({
    id: month,
    label: monthShort(month),
    value: sum(rows.filter((r) => {
      const day = dayOf(r);
      return day !== null && monthOf(dhakaDayKey(day)) === month;
    })),
    tone,
  }));
}

function spokenBars(prefix: string, bars: readonly MiniBar[]): string {
  return `${prefix}: ${bars.map((b) => `${b.label} ${formatTaka(b.value)}`).join(", ")}`;
}

/** Count of requests per group, largest first. */
function ranksBy(rows: readonly ExpenseRequest[], key: (r: ExpenseRequest) => { id: string; label: string }): MiniRank[] {
  const map = new Map<string, MiniRank>();
  for (const r of rows) {
    const { id, label } = key(r);
    const row = map.get(id) ?? { id, label, value: 0 };
    row.value += 1;
    map.set(id, row);
  }
  return [...map.values()];
}

const byProject = (r: ExpenseRequest) => (r.project ? { id: r.project.id, label: r.project.name } : { id: "other", label: "Other" });
const byRequester = (r: ExpenseRequest) => ({ id: r.requester.id, label: r.requester.name });

function statusRanks(rows: readonly ExpenseRequest[]): MiniRank[] {
  return STATUS_RANKS.map((s) => ({ ...s, value: byStatus(rows, s.id).length }));
}

function LoadingRow({ label, cards }: { label: string; cards: { label: string; icon: typeof Wallet }[] }) {
  return (
    <section aria-label={label} className={KPI_GRID}>
      {cards.map((c) => (
        <StatCard key={c.label} label={c.label} value="" icon={c.icon} loading />
      ))}
    </section>
  );
}

/** My requests: how many were sent and where they stand, what was asked for, what is waiting and what was paid. */
export function MyRequestStats({ rows }: { rows: readonly ExpenseRequest[] | null }) {
  if (!rows) {
    return (
      <LoadingRow
        label="My request totals"
        cards={[
          { label: "Requests", icon: ReceiptText },
          { label: "Amount asked", icon: Wallet },
          { label: "Waiting for payment", icon: Clock },
          { label: "Paid", icon: Banknote },
        ]}
      />
    );
  }
  const pending = byStatus(rows, "pending");
  const approved = byStatus(rows, "approved");
  const paid = byStatus(rows, "paid");
  const asked = rows.filter((r) => r.status !== "rejected");
  const askedBars = monthlyBars(asked, (r) => r.submittedAt);
  const paidBars = monthlyBars(paid, (r) => r.paidAt, "success");
  const lastPaid = paid.reduce<string | null>((latest, r) => (r.paidAt && (!latest || r.paidAt > latest) ? r.paidAt : latest), null);

  return (
    <section aria-label="My request totals" className={KPI_GRID}>
      <StatCard
        label="Requests"
        icon={ReceiptText}
        value={rows.length}
        footer={
          rows.length === 0 ? (
            <span className="bb-muted">None sent yet</span>
          ) : pending.length > 0 ? (
            <StatusTag tone="amber" icon={Hourglass}>
              {pending.length} pending
            </StatusTag>
          ) : (
            <StatusTag tone="done" icon={CircleCheck}>
              All decided
            </StatusTag>
          )
        }
        chart={rows.length > 0 ? <MiniRanks keepOrder showMore={false} limit={4} max={rows.length} label="My requests by status" rows={statusRanks(rows)} /> : null}
      />
      <StatCard
        label="Amount asked"
        icon={Wallet}
        tone="accent"
        value={formatTaka(sum(asked))}
        tabular
        className="bb-stat--stack"
        footer={<span className="bb-muted">Not counting rejected</span>}
        chart={asked.length > 0 ? <MiniBars bars={askedBars} highlight={askedBars.length - 1} formatValue={formatTaka} label={spokenBars("Asked per month", askedBars)} /> : null}
      />
      <StatCard
        label="Waiting for payment"
        icon={Clock}
        tone={approved.length > 0 ? "attention" : "muted"}
        value={formatTaka(sum(approved))}
        tabular
        className="bb-stat--stack"
        footer={<span className="bb-muted">{approved.length > 0 ? `${plural(approved.length, "request")} approved` : "Nothing to be paid"}</span>}
        chart={approved.length > 0 ? <MiniRanks rows={ranksBy(approved, byProject)} tone="attention" label="Approved, not paid, by project" /> : null}
      />
      <StatCard
        label="Paid"
        icon={Banknote}
        tone="success"
        value={formatTaka(sum(paid))}
        tabular
        className="bb-stat--stack"
        footer={<span className="bb-muted">{lastPaid ? `Last ${formatShortDate(lastPaid)}` : "Nothing paid yet"}</span>}
        chart={paid.length > 0 ? <MiniBars bars={paidBars} highlight={paidBars.length - 1} formatValue={formatTaka} label={spokenBars("Paid per month", paidBars)} /> : null}
      />
    </section>
  );
}

/** Approvals: what waits for a decision, what waits for payment, what was paid, and every request by status. */
export function ApprovalStats({ rows, entity }: { rows: readonly ExpenseRequest[] | null; entity: FinanceEntityFilter }) {
  if (!rows) {
    return (
      <LoadingRow
        label="Approval totals"
        cards={[
          { label: "Pending", icon: Hourglass },
          { label: "Waiting for payment", icon: Clock },
          { label: "Paid", icon: Banknote },
          { label: "Requests", icon: ReceiptText },
        ]}
      />
    );
  }
  const pending = byStatus(rows, "pending");
  const approved = byStatus(rows, "approved");
  const paid = byStatus(rows, "paid");
  const rejected = byStatus(rows, "rejected");
  const paidBars = monthlyBars(paid, (r) => r.paidAt, "success");

  return (
    <section aria-label="Approval totals" className={KPI_GRID}>
      <StatCard
        label="Pending"
        icon={Hourglass}
        tone={pending.length > 0 ? "attention" : "success"}
        value={pending.length}
        footer={
          pending.length > 0 ? (
            <span className="bb-muted">{formatTaka(sum(pending))} asked</span>
          ) : (
            <StatusTag tone="done" icon={CircleCheck}>
              Nothing to decide
            </StatusTag>
          )
        }
        chart={pending.length > 0 ? <MiniRanks rows={ranksBy(pending, byProject)} tone="attention" label="Pending requests by project" /> : null}
      />
      <StatCard
        label="Waiting for payment"
        icon={Clock}
        tone={approved.length > 0 ? "attention" : "muted"}
        value={formatTaka(sum(approved))}
        tabular
        className="bb-stat--stack"
        footer={<span className="bb-muted">{approved.length > 0 ? `${plural(approved.length, "request")} approved` : "Nothing to be paid"}</span>}
        chart={approved.length > 0 ? <MiniRanks rows={ranksBy(approved, byRequester)} tone="attention" label="Approved, not paid, by person" /> : null}
      />
      <StatCard
        label="Paid"
        icon={Banknote}
        tone="success"
        value={formatTaka(sum(paid))}
        tabular
        className="bb-stat--stack"
        footer={<span className="bb-muted">{paid.length > 0 ? plural(paid.length, "request") : "Nothing paid yet"}</span>}
        chart={paid.length > 0 ? <MiniBars bars={paidBars} highlight={paidBars.length - 1} formatValue={formatTaka} label={spokenBars("Paid per month", paidBars)} /> : null}
      />
      <StatCard
        label="Requests"
        icon={ReceiptText}
        tone="muted"
        value={rows.length}
        footer={<span className="bb-muted">{rejected.length > 0 ? `${rejected.length} rejected` : scopeName(entity)}</span>}
        chart={rows.length > 0 ? <MiniRanks keepOrder showMore={false} limit={4} max={rows.length} label={`Requests in ${scopeName(entity)} by status`} rows={statusRanks(rows)} /> : null}
      />
    </section>
  );
}
