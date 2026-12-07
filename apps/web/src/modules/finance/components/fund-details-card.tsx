"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { Banknote, FolderKanban, Hash, Landmark, Pencil, ReceiptText, Tag, UserRound, Users, Wallet, type LucideIcon } from "lucide-react";
import type { FinanceTransaction, Fund } from "@big-brain/types";
import { formatDayKey, formatTaka, formatTakaCompact } from "@big-brain/shared";
import { Avatar, Button, MiniBars, MiniRanks, Panel, StatCard, StatusTag, type MiniBar } from "@big-brain/ui";
import { routes } from "@/shared/nav/routes";
import { useAppearance } from "@/shared/theme/theme-provider";
import { categoryRows, receivedShare, toReceive } from "../lib/fund-view";

/**
 * The grant's header, kept short: award, received (with what is still to come from the funder),
 * spent and remaining (with what is in hand now), then one line of PI, RAs, award id and code.
 */
/** The category charts count in lakh of taka (one decimal): "৳3.4 lakh" in their tooltips. */
const lakhText = (n: number) => `৳${n.toLocaleString("en", { maximumFractionDigits: 1 })} lakh`;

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
          chart={budgetRanks.length > 0 ? <MiniRanks rows={budgetRanks} keepOrder max={scale} colorBy="category" formatValue={lakhText} label="Budget by category, in lakh" /> : null}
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
              <MiniBars bars={receivedBars} highlight={receivedBars.length - 1} formatValue={formatTakaCompact} label={`Received per month: ${receivedBars.map((b) => `${b.label} ${formatTakaCompact(b.value)}`).join(", ")}`} />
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
          chart={byCategory.length > 0 ? <MiniRanks rows={byCategory} keepOrder max={scale} colorBy="category" formatValue={lakhText} label="Spent by category, in lakh" /> : null}
        />
        <StatCard
          label="Remaining"
          icon={Wallet}
          tone={remaining < 0 ? "danger" : "accent"}
          className={stack}
          value={money(remaining)}
          tabular
          meter={fund.totalPoisha > 0 ? Math.round((Math.max(0, remaining) * 100) / fund.totalPoisha) : undefined}
          chart={leftRanks.length > 0 ? <MiniRanks rows={leftRanks} keepOrder max={scale} colorBy="category" formatValue={lakhText} label="Left in each category's budget, in lakh" /> : null}
          footer={
            <span className={fund.balancePoisha < 0 ? "text-danger" : undefined}>
              <span className="bb-mono font-semibold">{formatTaka(fund.balancePoisha)}</span> in hand now
            </span>
          }
        />
      </div>
      {/* Standard: the grant's people and ids as a card. The facts as soft tiles, the RAs as a list with their pay. */}
      <StandardGrantDetails fund={fund} onEdit={onEdit} />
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

function GrantFact({ icon: Icon, label, empty, children }: { icon: LucideIcon; label: string; empty?: boolean; children: ReactNode }) {
  return (
    <div className="bb-grant__tile">
      <dt>
        <Icon className="bb-ico" aria-hidden />
        {label}
      </dt>
      <dd className={empty ? "is-empty" : undefined}>{children}</dd>
    </div>
  );
}

/**
 * Standard only (FUI keeps its readout card above): the grant's dates in the head, Edit details as its action, the
 * facts (PI, award id, expense code, project) as soft tiles, and the research assistants as a list with each one's
 * monthly salary from this fund and the monthly total.
 */
function StandardGrantDetails({ fund, onEdit }: { fund: Fund; onEdit: () => void }) {
  const salaries = fund.assistants.map((p) => fund.assistantSalaries[p.id]).filter((n): n is number => n !== undefined);
  const monthly = salaries.reduce((sum, n) => sum + n, 0);
  return (
    <Panel
      title="Grant details"
      className="bb-grant fui:hidden"
      meta={`${formatDayKey(fund.startsOn)} to ${formatDayKey(fund.endsOn)}`}
      actions={
        <Button variant="secondary" size="sm" icon={Pencil} onClick={onEdit}>
          Edit details
        </Button>
      }
    >
      <div className="bb-grant__body">
        <dl className="bb-grant__facts">
          <GrantFact icon={UserRound} label="Principal investigator" empty={!fund.pi && !fund.piName}>
            {fund.pi ? (
              <span className="inline-flex min-w-0 items-center gap-2">
                <Avatar name={fund.pi.name} color={fund.pi.role.color} src={fund.pi.avatarUrl} size="sm" />
                <span className="min-w-0 truncate">{fund.pi.name}</span>
              </span>
            ) : (
              (fund.piName ?? "Not set")
            )}
          </GrantFact>
          <GrantFact icon={Hash} label="Award ID" empty={!fund.awardId}>
            {fund.awardId ? <span className="bb-mono">{fund.awardId}</span> : "Not set"}
          </GrantFact>
          <GrantFact icon={Tag} label="Expense code" empty={!fund.code}>
            {fund.code ? <span className="bb-grant__code">{fund.code}</span> : "Not set"}
          </GrantFact>
          <GrantFact icon={FolderKanban} label="Project" empty={!fund.project}>
            {fund.project ? (
              <Link className="bb-link" href={routes.project(fund.project.id)}>
                {fund.project.name}
              </Link>
            ) : (
              "None"
            )}
          </GrantFact>
        </dl>
        <section className="bb-grant__ras" aria-labelledby={`grant-ras-${fund.id}`}>
          <h3 id={`grant-ras-${fund.id}`} className="bb-grant__rashead">
            <span className="inline-flex items-center gap-2">
              <Users className="bb-ico" aria-hidden />
              Research assistants
            </span>
            <span className="bb-grant__count">{fund.assistants.length}</span>
          </h3>
          {fund.assistants.length === 0 ? (
            <p className="bb-grant__none">No research assistants on this fund yet.</p>
          ) : (
            <ul className="m-0 list-none p-0">
              {fund.assistants.map((p) => {
                const pay = fund.assistantSalaries[p.id];
                return (
                  <li key={p.id} className="bb-grant__ra">
                    <Avatar name={p.name} color={p.role.color} src={p.avatarUrl} size="sm" />
                    <span className="min-w-0 flex-1 truncate">{p.name}</span>
                    {pay !== undefined ? (
                      <span className="bb-grant__pay">
                        {formatTaka(pay)}
                        <small> a month</small>
                      </span>
                    ) : (
                      <span className="bb-grant__pay is-empty">No salary set</span>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
          {monthly > 0 ? (
            <div className="bb-grant__total">
              <span>Salaries each month</span>
              <b>{formatTaka(monthly)}</b>
            </div>
          ) : null}
        </section>
      </div>
    </Panel>
  );
}
