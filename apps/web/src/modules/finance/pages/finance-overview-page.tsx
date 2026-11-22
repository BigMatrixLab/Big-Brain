"use client";

import { useRef } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Banknote, CircleAlert, CircleCheck, Landmark, PiggyBank, ReceiptText, RotateCcw, TrendingUp, Wallet } from "lucide-react";
import type { FinanceOverview } from "@big-brain/types";
import { formatTaka, formatTakaCompact } from "@big-brain/shared";
import {
  BarChart,
  Button,
  DonutChart,
  EmptyState,
  FundSummary,
  Gauge,
  LineChart,
  LoadingRegion,
  MiniBars,
  MiniSplit,
  Panel,
  Skeleton,
  StatCard,
  StatusTag,
} from "@big-brain/ui";
import { api } from "@/shared/api/client";
import { useResource } from "@/shared/data/use-resource";
import { routes } from "@/shared/nav/routes";
import { useViewer } from "@/shared/session/viewer";
import { ENTITY_FILTER_OPTIONS, useEntityFilter } from "@/shell/entity-filter";
import { PageHeader, usePageTitle } from "@/shell/page-header";
import { NoAccess, PageError, RequireLevel } from "@/shell/states";
import { MonthStatusPanel } from "../components/month-status-panel";
import { monthLabel, monthOnly, monthShort, percentChange } from "../lib/finance-view";

/** Chart ticks in thousands of taka. */
const thousands = (poisha: number) => `${Math.round(poisha / 100_000)}k`;

function NotSuperadmin() {
  return (
    <NoAccess>
      Finance records are limited to Superadmins. You can still see{" "}
      <Link className="bb-link" href={routes.expenseRequests}>
        your expense requests
      </Link>{" "}
      and{" "}
      <Link className="bb-link" href={routes.salary}>
        your salary
      </Link>
      .
    </NoAccess>
  );
}

/** Finance overview (HANDOFF page 16). Superadmin only. */
export default function FinanceOverviewPage() {
  return (
    <RequireLevel level="superadmin" fallback={<FinanceNoAccess />}>
      <Overview />
    </RequireLevel>
  );
}

/** The no-access state is the page's only h1, so the header only sets the titles. */
function FinanceNoAccess() {
  usePageTitle("Finance");
  return <NotSuperadmin />;
}

function HeaderLinks() {
  return (
    <>
      <Link href={routes.expenseRequests} className="bb-btn bb-btn--secondary">
        <ReceiptText className="bb-ico" aria-hidden />
        Expense requests
      </Link>
      <Link href={routes.salary} className="bb-btn bb-btn--secondary">
        <Banknote className="bb-ico" aria-hidden />
        My salary
      </Link>
    </>
  );
}

function Overview() {
  const router = useRouter();
  const { entity } = useEntityFilter();
  const isSuperadmin = useViewer().can("superadmin");
  const overview = useResource(() => api.finance.overview({ entity }), [entity]);
  // After closing or reopening a month, keep the page in place while the numbers reload.
  const last = useRef<FinanceOverview | null>(null);
  if (overview.status === "ready") last.current = overview.data;
  if (overview.status === "error" || last.current?.entity !== entity) last.current = overview.status === "ready" ? overview.data : null;
  const entityName = ENTITY_FILTER_OPTIONS.find((o) => o.value === entity)?.label ?? "All";
  const description = entity === "all" ? "All funds for Solutions and Lab, combined." : `Funds tagged ${entityName}. Change the entity in the toolbar.`;

  if (overview.status === "error") {
    if (overview.error.code === "forbidden") return <FinanceNoAccess />;
    return (
      <>
        <PageHeader title="Finance" description={description} actions={<HeaderLinks />} />
        <PageError error={overview.error} onRetry={overview.reload} title="Could not load Finance" />
      </>
    );
  }

  const data = last.current;
  const loading = data === null;

  return (
    <>
      <PageHeader title="Finance" description={description} actions={<HeaderLinks />} />
      <div className="flex flex-col gap-6">
        <Stats data={data} />
        <Charts data={data} onRetry={overview.reload} />
        <section id="funds" aria-labelledby="funds-heading" className="flex min-w-0 scroll-mt-20 flex-col gap-3">
          {/* The Dashboard's section bar: the title on hatching, a rule, and the action as a chip. */}
          <div className="bb-sectionhead flex flex-wrap items-center justify-between gap-2">
            <h2 id="funds-heading" className="bb-section m-0">
              Funds
            </h2>
            <span className="bb-sectionhead__rule" aria-hidden />
          </div>
          {loading ? (
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              <FundSummary name="Loading fund" totalPoisha={0} spentPoisha={0} heads={[]} loading />
              <FundSummary name="Loading fund" totalPoisha={0} spentPoisha={0} heads={[]} loading className="max-lg:hidden" />
            </div>
          ) : data.funds.length === 0 ? (
            <EmptyState icon={Landmark} title="No funds yet" headingLevel={3} panel>
              Grants, investment and client payments appear here once a Superadmin adds them.
            </EmptyState>
          ) : (
            <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-2">
              {balanceColumns(data.funds, (f) => 4 + f.heads.length).map((column, ci) => (
              <div key={ci} className="flex min-w-0 flex-col gap-4">
              {column.map((fund) => (
                <FundSummary
                  key={fund.id}
                  name={fund.name}
                  entity={fund.entityId}
                  kind={fund.type === "grant" ? "Grant" : fund.type === "client" ? "Client payment" : fund.type === "investment" ? "Investment" : "Internal"}
                  totalPoisha={fund.totalPoisha}
                  spentPoisha={fund.spentPoisha}
                  heads={fund.heads.map((h) => ({ id: h.id, name: h.name, allocatedPoisha: h.allocatedPoisha, spentPoisha: h.spentPoisha }))}
                  closedThrough={data.closedThrough ?? undefined}
                  reopenHref={isSuperadmin ? "#months" : undefined}
                  onViewAll={() => router.push(routes.fund(fund.id))}
                  onOpenHead={(head) => router.push(`${routes.fund(fund.id)}&head=${encodeURIComponent(head.id)}`)}
                />
              ))}
              </div>
              ))}
            </div>
          )}
        </section>
        {data ? (
          <MonthStatusPanel months={data.months} onChanged={overview.reload} />
        ) : null}
      </div>
    </>
  );
}

/**
 * Traffic light for budget used, as the Dashboard's statuses: green under
 * 75%, amber from 75% (watch it), red from 100% (over budget).
 */
function budgetTone(pct: number): "success" | "attention" | "danger" {
  return pct >= 100 ? "danger" : pct >= 75 ? "attention" : "success";
}

/**
 * Each fund as a compact row: name and percent, then a meter in its traffic
 * light with 25% ticks, and spent of total. Fits the height of its neighbour.
 */
const FUND_CELLS = 12;

function FundMeters({ funds }: { funds: FinanceOverview["funds"] }) {
  return (
    <ul className="bb-fundmeters" aria-label="Budget used by fund">
      {funds.map((f) => {
        const pct = usedPct(f);
        return (
          <li key={f.id} className={`bb-fundmeter is-${budgetTone(pct)}`}>
            <span className="bb-fundmeter__top">
              <span className="bb-fundmeter__name" title={f.name}>
                {f.name}
              </span>
              <b className="bb-fundmeter__pct">{pct}%</b>
            </span>
            <span className="bb-fundmeter__row">
              <span className="bb-fundmeter__track fui:hidden" aria-hidden>
                <i style={{ width: `${Math.min(100, pct)}%` }} />
              </span>
              {/* FUI: whole cells, like the Notifications level meters, so the fill never stops mid-cell. */}
              <span className="bb-cells bb-fundmeter__levels standard:hidden" aria-hidden>
                {Array.from({ length: FUND_CELLS }, (_, i) => (
                  <i key={i} className={i < Math.round((Math.min(100, pct) / 100) * FUND_CELLS) ? "is-on" : undefined} />
                ))}
              </span>
              <span className="bb-fundmeter__money">
                {formatTakaCompact(f.spentPoisha)} <span>/ {formatTakaCompact(f.totalPoisha)}</span>
              </span>
            </span>
          </li>
        );
      })}
    </ul>
  );
}

/** Two columns of about equal size, order kept: each item goes to the shorter column so far. */
function balanceColumns<T>(items: readonly T[], size: (item: T) => number): [T[], T[]] {
  const columns: [T[], T[]] = [[], []];
  const heights = [0, 0];
  for (const item of items) {
    const i = (heights[0] ?? 0) <= (heights[1] ?? 0) ? 0 : 1;
    columns[i].push(item);
    heights[i] = (heights[i] ?? 0) + size(item);
  }
  return columns;
}
/** Percent of a fund's agreed amount spent. */
function usedPct(fund: { totalPoisha: number; spentPoisha: number }): number {
  return fund.totalPoisha > 0 ? Math.round((fund.spentPoisha / fund.totalPoisha) * 100) : 0;
}

/**
 * Money figures need room, so the row is two full rows on wide screens:
 * the three money cards (two of six columns each), then Waiting for
 * approval (two) and Funds (four, room for every fund). No gaps.
 */
const STATS_GRID = "grid grid-cols-1 items-stretch gap-3 sm:grid-cols-2 sm:gap-4 lg:grid-cols-6 [&>*]:min-w-0 lg:[&>*:nth-child(-n+3)]:col-span-2 lg:[&>*:nth-child(4)]:col-span-2 lg:[&>*:nth-child(5)]:col-span-4 max-lg:[&>*:last-child:nth-child(odd)]:sm:col-span-2";

/** The KPI row, built like the Dashboard summary: icon, figure, a footer tag and a small chart at the foot. */
function Stats({ data }: { data: FinanceOverview | null }) {
  if (!data) {
    return (
      <section aria-label="Summary" className={STATS_GRID}>
        <StatCard label="Balance" value="" loading icon={Wallet} />
        <StatCard label="Received" value="" loading icon={Landmark} />
        <StatCard label="Spent this month" value="" loading icon={ReceiptText} />
        <StatCard label="Waiting for approval" value="" loading icon={CircleAlert} />
        <StatCard label="Funds" value="" loading icon={PiggyBank} />
      </section>
    );
  }
  const current = data.months.at(-1)?.month;
  const previous = data.months.at(-2)?.month;
  const change = percentChange(data.spentThisMonthPoisha, data.spentLastMonthPoisha);
  const months = data.months;
  const last = months.length - 1;
  const left = Math.max(0, data.receivedPoisha - data.spentPoisha);
  const overBudget = data.funds.filter((f) => f.spentPoisha > f.totalPoisha).length;
  const nearLimit = data.funds.filter((f) => f.spentPoisha <= f.totalPoisha && usedPct(f) >= 75).length;

  return (
    <section aria-label="Summary" className={STATS_GRID}>
      <StatCard
        className="bb-stat--stack"
        label="Balance"
        icon={Wallet}
        tone={data.balancePoisha < 0 ? "danger" : "accent"}
        value={formatTakaCompact(data.balancePoisha)}
        tabular
        footer={
          data.balancePoisha < 0 ? (
            <StatusTag tone="red" icon={CircleAlert}>
              Overspent
            </StatusTag>
          ) : (
            <span className="bb-muted">Received minus spent</span>
          )
        }
        chart={
          data.receivedPoisha > 0 ? (
            <div className="flex flex-col gap-2">
              <dl className="bb-statfacts">
                <div>
                  <dt>Received</dt>
                  <dd>{formatTakaCompact(data.receivedPoisha)}</dd>
                </div>
                <div>
                  <dt>
                    <i className="bb-statfacts__dot" style={{ background: "var(--chart-attention)" }} aria-hidden />
                    Spent
                  </dt>
                  <dd>
                    {formatTakaCompact(data.spentPoisha)} <small>{Math.round((data.spentPoisha / data.receivedPoisha) * 100)}%</small>
                  </dd>
                </div>
                <div>
                  <dt>
                    <i className="bb-statfacts__dot" style={{ background: "var(--chart-success)" }} aria-hidden />
                    Left
                  </dt>
                  <dd>
                    {formatTakaCompact(left)} <small>{Math.round((left / data.receivedPoisha) * 100)}%</small>
                  </dd>
                </div>
              </dl>
              <MiniSplit
                label={`${formatTakaCompact(data.spentPoisha)} spent, ${formatTakaCompact(left)} left of ${formatTakaCompact(data.receivedPoisha)} received`}
                parts={[
                  { id: "spent", label: "Spent", value: Math.round(data.spentPoisha / 100), tone: "attention" },
                  { id: "left", label: "Left", value: Math.round(left / 100), tone: "success" },
                ]}
                legend={false}
              />
            </div>
          ) : null
        }
      />
      <StatCard
        className="bb-stat--stack"
        label="Received"
        icon={Landmark}
        tone="success"
        value={formatTakaCompact(data.receivedPoisha)}
        tabular
        footer={<span className="bb-muted">All funds, all time</span>}
        chart={
          months.length > 0 ? (
            <MiniBars
              bars={months.map((m) => ({ id: m.month, label: monthShort(m.month), value: m.incomePoisha, tone: "success" as const }))}
              highlight={last}
              label={`Received per month: ${months.map((m) => `${monthShort(m.month)} ${formatTakaCompact(m.incomePoisha)}`).join(", ")}`}
            />
          ) : null
        }
      />
      <StatCard
        className="bb-stat--stack"
        label="Spent this month"
        icon={ReceiptText}
        tone="attention"
        value={formatTakaCompact(data.spentThisMonthPoisha)}
        tabular
        trend={
          change === null
            ? undefined
            : { direction: change > 0 ? "up" : change < 0 ? "down" : "flat", value: `${Math.abs(change)}%`, sentiment: change > 0 ? "attention" : "neutral" }
        }
        comparison={previous ? `vs ${monthOnly(previous)}${current ? ` · ${monthOnly(current)} so far` : ""}` : undefined}
        chart={
          months.length > 0 ? (
            <MiniBars
              bars={months.map((m) => ({ id: m.month, label: monthShort(m.month), value: m.expensePoisha, tone: "attention" as const }))}
              highlight={last}
              label={`Spent per month: ${months.map((m) => `${monthShort(m.month)} ${formatTakaCompact(m.expensePoisha)}`).join(", ")}`}
            />
          ) : null
        }
      />
      <StatCard
        className="bb-stat--stack"
        label="Waiting for approval"
        icon={CircleAlert}
        tone={data.pendingRequests > 0 ? "attention" : "success"}
        value={String(data.pendingRequests)}
        href={`${routes.expenseRequests}?tab=approvals`}
        footer={
          data.pendingRequests > 0 ? (
            <StatusTag tone="amber" icon={ReceiptText}>
              {formatTakaCompact(data.pendingRequestsPoisha)} requested
            </StatusTag>
          ) : (
            <StatusTag tone="done" icon={CircleCheck}>
              Nothing to approve
            </StatusTag>
          )
        }
        chart={
          data.pendingRequests > 0 ? (
            <dl className="bb-statfacts">
              <div>
                <dt>Average request</dt>
                <dd>{formatTakaCompact(Math.round(data.pendingRequestsPoisha / data.pendingRequests))}</dd>
              </div>
              <div>
                <dt>Balance after approval</dt>
                <dd className={data.balancePoisha - data.pendingRequestsPoisha < 0 ? "is-danger" : undefined}>
                  {formatTakaCompact(data.balancePoisha - data.pendingRequestsPoisha)}
                </dd>
              </div>
              <div>
                <dt>Share of balance</dt>
                <dd>{data.balancePoisha > 0 ? `${Math.max(1, Math.round((data.pendingRequestsPoisha / data.balancePoisha) * 100))}%` : "-"}</dd>
              </div>
            </dl>
          ) : null
        }
      />
      <StatCard
        className="bb-stat--stack"
        label="Funds"
        icon={PiggyBank}
        tone={overBudget > 0 ? "danger" : "muted"}
        value={data.funds.length}
        footer={
          overBudget > 0 ? (
            <StatusTag tone="red" icon={CircleAlert}>
              {overBudget} over budget
            </StatusTag>
          ) : nearLimit > 0 ? (
            <StatusTag tone="amber" icon={CircleAlert}>
              {nearLimit} near the limit
            </StatusTag>
          ) : (
            <span className="bb-muted">Budget used</span>
          )
        }
        chart={
          data.funds.length > 0 ? (
            <FundMeters funds={data.funds} />
          ) : null
        }
      />
    </section>
  );
}
function ChartEmpty({ text }: { text: string }) {
  return (
    <EmptyState icon={Wallet} title="Nothing recorded yet" headingLevel={3}>
      {text}
    </EmptyState>
  );
}

function ChartError({ onRetry }: { onRetry: () => void }) {
  return (
    <EmptyState
      alert
      icon={CircleAlert}
      title="Could not load the chart"
      headingLevel={3}
      action={
        <Button variant="secondary" icon={RotateCcw} onClick={onRetry}>
          Retry
        </Button>
      }
    >
      The numbers did not arrive. Try again in a moment.
    </EmptyState>
  );
}

function Charts({ data, onRetry }: { data: FinanceOverview | null; onRetry: () => void }) {
  const months = data?.months ?? [];
  const income = months.map((m) => m.incomePoisha);
  const expense = months.map((m) => m.expensePoisha);
  const noMoney = months.every((m) => m.incomePoisha === 0 && m.expensePoisha === 0);
  const first = months[0];
  const last = months.at(-1);
  const totalIncome = income.reduce((a, b) => a + b, 0);
  const totalExpense = expense.reduce((a, b) => a + b, 0);
  const summary =
    first && last
      ? `From ${monthLabel(first.month)} to ${monthLabel(last.month)}, ${formatTakaCompact(totalIncome)} came in and ${formatTakaCompact(totalExpense)} went out.`
      : "Income and expense by month";
  const heads = (data?.byHead ?? []).filter((h) => h.spentPoisha > 0);

  // The charts measure their width when they mount, so mount them only once data is here.
  if (!data) {
    return (
      <LoadingRegion label="Loading charts" className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Skeleton shape="block" height={300} />
        <Skeleton shape="block" height={300} />
        <Skeleton shape="block" height={300} />
        <Skeleton shape="block" height={300} />
      </LoadingRegion>
    );
  }

  const spentTotal = heads.reduce((sum, h) => sum + h.spentPoisha, 0);
  const net = totalIncome - totalExpense;
  const topHead = [...heads].sort((a, b) => b.spentPoisha - a.spentPoisha)[0];
  const range = first && last ? `${monthShort(first.month)} to ${monthShort(last.month)}, ${monthOnly(last.month)} so far` : "By month";

  // Each chart sits in a card like the rest of the page; the card's title names it.
  return (
    <section aria-label="Charts" className="grid grid-cols-1 items-start gap-4 lg:grid-cols-2">
      {/* Two columns; each card follows the one above it, with no gap left by a taller neighbour. */}
      <div className="flex min-w-0 flex-col gap-4">
        <Panel title="Income and expense" headingLevel={2} icon={TrendingUp} meta={range} className="bb-chartcard min-w-0">
          <LineChart
            className="w-full"
            title="Income and expense by month, BDT"
            labels={months.map((m) => monthShort(m.month))}
            fullLabels={months.map((m) => monthLabel(m.month))}
            series={[
              { id: "expense", label: "Expense", values: noMoney ? months.map(() => null) : expense, tone: "attention" },
              { id: "income", label: "Income", values: noMoney ? months.map(() => null) : income, tone: "success" },
            ]}
            summary={summary}
            formatValue={(v) => formatTaka(v)}
            formatTick={thousands}
            readouts={[
              { label: "Came in", value: formatTakaCompact(totalIncome), tone: "success" },
              { label: "Went out", value: formatTakaCompact(totalExpense) },
              { label: "Net", value: `${net < 0 ? "−" : "+"}${formatTakaCompact(Math.abs(net))}`, tone: net < 0 ? "danger" : "success" },
            ]}
            difference={{ label: "Net", of: ["income", "expense"] }}
            status="ready"
            empty={<ChartEmpty text="Income and expenses appear here by month." />}
            error={<ChartError onRetry={onRetry} />}
          />
        </Panel>
        <Panel
          title="Share of spending"
          headingLevel={2}
          icon={ReceiptText}
          meta="All time, BDT"
          className="bb-chartcard min-w-0"
        >
          <DonutChart
            className="w-full"
            title="Share of spending by budget head"
            data={[...heads]
              .sort((a, b) => b.spentPoisha - a.spentPoisha)
              .map((h) => ({ id: h.name, label: h.name, value: h.spentPoisha }))}
            formatValue={formatTakaCompact}
            centerLabel="spent"
            center="largest"
            size={176}
            readouts={[
              { label: "Spent", value: formatTakaCompact(spentTotal) },
              ...(topHead ? [{ label: "Largest", value: topHead.name, note: `${Math.round((topHead.spentPoisha / Math.max(1, spentTotal)) * 100)}%` }] : []),
              { label: "Heads", value: String(heads.length) },
            ]}
            empty={<ChartEmpty text="Spending by budget head appears here." />}
            error={<ChartError onRetry={onRetry} />}
          />
        </Panel>
      </div>
      <div className="flex min-w-0 flex-col gap-4">
        <Panel title="Spent by budget head" headingLevel={2} icon={PiggyBank} meta="All time, BDT" className="bb-chartcard min-w-0">
          <BarChart
            className="w-full"
            title="Spent by budget head, all time, BDT"
            data={heads.map((h) => ({ id: h.name, label: h.name, value: h.spentPoisha }))}
            formatValue={(v) => formatTaka(v)}
            formatBarLabel={formatTakaCompact}
            colorBy="category"
            height={272}
            status="ready"
            empty={<ChartEmpty text="Spending by budget head appears here." />}
            error={<ChartError onRetry={onRetry} />}
          />
        </Panel>
        <FundGauges funds={data.funds} />
      </div>
    </section>
  );
}
/** One ring per fund: how much of the agreed amount is spent. Red over 100%, amber from 90%. */
function FundGauges({ funds }: { funds: FinanceOverview["funds"] }) {
  return (
    <Panel
      title="Budget used by fund"
      headingLevel={2}
      icon={Landmark}
      meta={funds.length > 0 ? `${funds.length} ${funds.length === 1 ? "fund" : "funds"}` : undefined}
      className="bb-chartcard min-w-0"
    >
      {funds.length === 0 ? (
        <ChartEmpty text="Each fund's budget used appears here." />
      ) : (
        <div className="flex flex-1 flex-wrap content-center justify-around gap-6 py-2">
          {funds.map((fund) => {
            const pct = fund.totalPoisha > 0 ? (fund.spentPoisha / fund.totalPoisha) * 100 : 0;
            return (
              <Gauge
                key={fund.id}
                value={pct}
                label={fund.name}
                unit="used"
                tone={budgetTone(pct)}
              />
            );
          })}
        </div>
      )}
    </Panel>
  );
}
