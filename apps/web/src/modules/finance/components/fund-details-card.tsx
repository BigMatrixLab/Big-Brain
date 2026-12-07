"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { Banknote, Landmark, Pencil, ReceiptText, Wallet } from "lucide-react";
import type { FinanceTransaction, Fund } from "@big-brain/types";
import { formatDayKey, formatTaka, formatTakaCompact } from "@big-brain/shared";
import { Button, MiniBars, MiniRanks, Panel, StatCard, StatusTag, type MiniBar } from "@big-brain/ui";
import { routes } from "@/shared/nav/routes";
import { useAppearance } from "@/shared/theme/theme-provider";
import { categoryRows, receivedShare, toReceive } from "../lib/fund-view";

/**
 * The grant's header, kept short: award, received (with what is still to come from the funder),
 * spent and remaining (with what is in hand now), then one line of PI, RAs, award id and code.
 */
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** Money received in each of the last six months that have any entry (oldest first), for the Received card. */
function monthlyIncome(transactions: readonly FinanceTransaction[]): MiniBar[] {
  const income = transactions.filter((t) => t.direction === "income" && !t.voidedAt);
  if (income.length === 0) return [];
  const last = income.reduce((m, t) => (t.occurredOn.slice(0, 7) > m ? t.occurredOn.slice(0, 7) : m), "0000-00");
  const [y = 0, mo = 1] = last.split("-").map(Number);
  return Array.from({ length: 6 }, (_, i) => {
    const d = new Date(Date.UTC(y, mo - 1 - (5 - i), 1));
    const month = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
    const value = income.filter((t) => t.occurredOn.startsWith(month)).reduce((n, t) => n + t.amountPoisha, 0);
    return { id: month, label: MONTHS[d.getUTCMonth()] ?? month, value, tone: "success" as const };
  });
}

export function FundDetailsCard({ fund, transactions, onEdit }: { fund: Fund; transactions?: readonly FinanceTransaction[]; onEdit: () => void }) {
  const remaining = fund.totalPoisha - fund.spentPoisha;
  const due = toReceive(fund);
  const spentPct = fund.totalPoisha > 0 ? Math.round((fund.spentPoisha * 100) / fund.totalPoisha) : 0;
  // FUI: KPI cards with tiny charts and the note under the figure, as on the Dashboard. Standard keeps the plain cards.
  const fui = useAppearance().theme === "fui";
  const stack = fui ? "bb-stat--stack" : undefined;
  // FUI: "৳45 lakh" in the KPI cards, as on the Dashboard; the exact amounts are in the register. Standard keeps the full figure.
  const money = (poisha: number) => (fui ? formatTakaCompact(poisha) : formatTaka(poisha));
  // Each KPI card gets a tiny chart, so all four fill their height like the Dashboard's: budget, received
  // per month, spent and what is left, per category in lakh (whole lakh, at least 1 when above 0).
  // Lakh with one decimal (৳33,000 shows as 0.3), so small amounts are not all rounded up to 1.
  const lakh = (poisha: number) => Math.round(poisha / 1_00_000_0) / 10;
  const cats = fui ? categoryRows(fund).rows : [];
  const budgetRanks = cats.filter((r) => r.allocatedPoisha > 0).map((r) => ({ id: r.category, label: r.label, value: lakh(r.allocatedPoisha) }));
  const byCategory = cats.filter((r) => r.spentPoisha > 0).map((r) => ({ id: r.category, label: r.label, value: lakh(r.spentPoisha) }));
  const leftRanks = cats
    .filter((r) => r.allocatedPoisha > 0)
    .map((r) => ({ id: r.category, label: r.label, value: lakh(Math.max(0, r.allocatedPoisha - r.spentPoisha)), tone: r.spentPoisha > r.allocatedPoisha ? ("danger" as const) : undefined }));
  // One scale for the three category charts: the largest budget, so bars compare across cards.
  const scale = Math.max(1, ...budgetRanks.map((r) => r.value), ...byCategory.map((r) => r.value));
  const receivedBars = fui ? monthlyIncome(transactions ?? []) : [];
  const facts: { label: string; value: ReactNode }[] = [
    { label: "PI", value: fund.pi?.name ?? fund.piName },
    // Each RA with their own monthly salary from this fund: "Nadia Karim (৳35,000.00 a month)".
    {
      label: "RAs",
      value: fund.assistants.length
        ? fund.assistants.map((p) => (fund.assistantSalaries[p.id] !== undefined ? `${p.name} (${formatTaka(fund.assistantSalaries[p.id] ?? 0)} a month)` : p.name)).join(", ")
        : null,
    },
    { label: "Award ID", value: fund.awardId },
    { label: "Code", value: fund.code },
    // A link back to the project this fund pays for; left out when the fund names none.
    ...(fund.project
      ? [{ label: "Project", value: <Link className="bb-link" href={routes.project(fund.project.id)}>{fund.project.name}</Link> }]
      : []),
  ];

  return (
    <section aria-label="Fund details" className="flex flex-col gap-3">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 sm:gap-4 xl:grid-cols-4">
        <StatCard
          label="Total award"
          icon={Landmark}
          className={stack}
          value={money(fund.totalPoisha)}
          tabular
          footer={<span className="bb-muted">From {fund.source}</span>}
          chart={budgetRanks.length > 0 ? <MiniRanks rows={budgetRanks} keepOrder max={scale} colorBy="category" label="Budget by category, in lakh" /> : null}
        />
        <StatCard
          label="Received"
          icon={Banknote}
          tone="success"
          className={stack}
          value={money(fund.receivedPoisha)}
          tabular
          // FUI: money received per month instead of the progress bar.
          progress={fui ? undefined : Math.min(100, receivedShare(fund))}
          chart={
            receivedBars.length > 0 ? (
              <MiniBars bars={receivedBars} highlight={receivedBars.length - 1} label={`Received per month: ${receivedBars.map((b) => `${b.label} ${formatTakaCompact(b.value)}`).join(", ")}`} />
            ) : null
          }
          footer={
            due < 0 ? (
              <StatusTag tone="amber" icon={Banknote}>
                Received more than the award
              </StatusTag>
            ) : due === 0 ? (
              <span className="bb-muted">All of the award received</span>
            ) : (
              <span>
                <span className="bb-mono font-semibold text-attention">{formatTaka(due)}</span> still to receive
              </span>
            )
          }
        />
        <StatCard
          label="Total spent"
          icon={ReceiptText}
          tone="attention"
          className={stack}
          value={money(fund.spentPoisha)}
          tabular
          footer={<span className="bb-muted">{spentPct}% of the award</span>}
          meter={fund.totalPoisha > 0 ? spentPct : undefined}
          chart={byCategory.length > 0 ? <MiniRanks rows={byCategory} keepOrder max={scale} colorBy="category" label="Spent by category, in lakh" /> : null}
        />
        <StatCard
          label="Remaining"
          icon={Wallet}
          tone={remaining < 0 ? "danger" : "accent"}
          className={stack}
          value={money(remaining)}
          tabular
          meter={fund.totalPoisha > 0 ? Math.round((Math.max(0, remaining) * 100) / fund.totalPoisha) : undefined}
          chart={leftRanks.length > 0 ? <MiniRanks rows={leftRanks} keepOrder max={scale} colorBy="category" label="Left in each category's budget, in lakh" /> : null}
          footer={
            <span className={fund.balancePoisha < 0 ? "text-danger" : undefined}>
              <span className="bb-mono font-semibold">{formatTaka(fund.balancePoisha)}</span> in hand now
            </span>
          }
        />
      </div>
      <div className="bb-panel bb-cut flex flex-wrap items-center justify-between gap-x-6 gap-y-2 px-4 py-2 fui:hidden">
        <dl className="m-0 flex flex-wrap gap-x-6 gap-y-1 type-ui">
          {facts.map((f) => (
            <div key={f.label} className="flex min-w-0 gap-1.5">
              <dt className="bb-muted">{f.label}</dt>
              <dd className={`m-0 min-w-0 break-words ${f.value ? "text-text" : "bb-muted"}`}>{f.value ?? "Not set"}</dd>
            </div>
          ))}
        </dl>
        <Button variant="ghost" size="sm" icon={Pencil} onClick={onEdit}>
          Edit details
        </Button>
      </div>
      {/* FUI: the grant's people and ids as readout tiles in a titled card, like the portfolio's totals. */}
      <Panel
        title="Grant details"
        className="hidden fui:block"
        meta={`${formatDayKey(fund.startsOn)} to ${formatDayKey(fund.endsOn)} · ${fund.assistants.length} ${fund.assistants.length === 1 ? "RA" : "RAs"}`}
        actions={<Button variant="ghost" size="sm" icon={Pencil} onClick={onEdit}>Edit details</Button>}>
        <dl className="bb-tabletotals bb-facts" aria-label="Grant details">
          {facts.map((f) =>
            f.label === "RAs" && fund.assistants.length > 0 ? (
              // One line per RA: the name, and their monthly salary from this fund on the right.
              <div key={f.label} className="bb-facts__wide">
                <dt>RAs</dt>
                <dd className="bb-facts__list">
                  <ul className="m-0 list-none p-0">
                    {fund.assistants.map((p) => (
                      <li key={p.id}>
                        <span className="min-w-0 truncate">{p.name}</span>
                        {fund.assistantSalaries[p.id] !== undefined ? (
                          <span className="bb-facts__pay">
                            {formatTaka(fund.assistantSalaries[p.id] ?? 0)}
                            <small>/month</small>
                          </span>
                        ) : (
                          <span className="bb-facts__pay bb-facts__empty">No salary set</span>
                        )}
                      </li>
                    ))}
                  </ul>
                </dd>
              </div>
            ) : (
              <div key={f.label} className={f.label === "RAs" ? "bb-facts__wide" : undefined}>
                <dt>{f.label}</dt>
                <dd className={f.value ? undefined : "bb-facts__empty"}>{f.value ?? "Not set"}</dd>
              </div>
            ),
          )}
        </dl>
      </Panel>
    </section>
  );
}
