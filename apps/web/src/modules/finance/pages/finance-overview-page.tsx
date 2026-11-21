"use client";

import { useRef } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Banknote, CircleAlert, Landmark, ReceiptText, RotateCcw, Wallet } from "lucide-react";
import type { FinanceOverview } from "@big-brain/types";
import { formatTaka, formatTakaCompact } from "@big-brain/shared";
import { BarChart, Button, DonutChart, EmptyState, FundSummary, Gauge, LineChart, LoadingRegion, Skeleton, StatCard } from "@big-brain/ui";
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
      <Link href={routes.salary} className="bb-btn bb-btn--ghost">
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
        <section aria-labelledby="funds-heading" className="flex flex-col gap-3">
          <h2 id="funds-heading" className="bb-section m-0">
            Funds
          </h2>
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
              {data.funds.map((fund) => (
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
          )}
        </section>
        <Charts data={data} onRetry={overview.reload} />
        {data ? (
          <MonthStatusPanel months={data.months} onChanged={overview.reload} />
        ) : null}
      </div>
    </>
  );
}

function Stats({ data }: { data: FinanceOverview | null }) {
  if (!data) {
    return (
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <StatCard label="Balance" value="" loading icon={Wallet} />
        <StatCard label="Spent this month" value="" loading icon={ReceiptText} />
        <StatCard label="Waiting for approval" value="" loading icon={CircleAlert} />
      </div>
    );
  }
  const current = data.months.at(-1)?.month;
  const previous = data.months.at(-2)?.month;
  const change = percentChange(data.spentThisMonthPoisha, data.spentLastMonthPoisha);
  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
      <StatCard
        label="Balance"
        className="bb-ink"
        icon={Wallet}
        tone={data.balancePoisha < 0 ? "danger" : "accent"}
        value={formatTakaCompact(data.balancePoisha)}
        tabular
        footer={
          <span className="bb-muted">
            {formatTaka(data.receivedPoisha)} received, {formatTaka(data.spentPoisha)} spent
          </span>
        }
      />
      <StatCard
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
        comparison={previous ? `vs ${monthOnly(previous)}${current ? `, ${monthOnly(current)} so far` : ""}` : undefined}
      />
      <StatCard
        label="Waiting for approval"
        icon={CircleAlert}
        tone={data.pendingRequests > 0 ? "attention" : "success"}
        value={String(data.pendingRequests)}
        href={`${routes.expenseRequests}?tab=approvals`}
        footer={
          data.pendingRequests > 0 ? (
            <span className="bb-muted">{formatTaka(data.pendingRequestsPoisha)} requested. Open approvals</span>
          ) : (
            <span className="bb-muted">Nothing to approve</span>
          )
        }
      />
    </div>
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
        <Skeleton shape="block" height={232} />
        <Skeleton shape="block" height={232} />
      </LoadingRegion>
    );
  }

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
      <div className="flex min-w-0 flex-col">
        <LineChart
          className="w-full"
          title="Income and expense by month, BDT"
          labels={months.map((m) => monthShort(m.month))}
          fullLabels={months.map((m) => monthLabel(m.month))}
          series={[
            { id: "expense", label: "Expense", values: noMoney ? months.map(() => null) : expense },
            { id: "income", label: "Income", values: noMoney ? months.map(() => null) : income },
          ]}
          summary={summary}
          formatValue={(v) => formatTaka(v)}
          formatTick={thousands}
          status="ready"
          empty={<ChartEmpty text="Income and expenses appear here by month." />}
          error={<ChartError onRetry={onRetry} />}
        />
        <p className="bb-muted type-meta m-0 mt-2">{last ? `${monthLabel(last.month)} shows the month so far.` : null}</p>
      </div>
      <div className="min-w-0">
        <BarChart
          className="w-full"
          title="Spent by budget head, all time, BDT"
          data={heads.map((h) => ({ id: h.name, label: h.name, value: h.spentPoisha }))}
          formatValue={(v) => formatTaka(v)}
          formatBarLabel={formatTakaCompact}
          status="ready"
          empty={<ChartEmpty text="Spending by budget head appears here." />}
          error={<ChartError onRetry={onRetry} />}
        />
      </div>
      <div className="min-w-0">
        <DonutChart
          className="w-full"
          title="Share of spending by budget head"
          data={[...heads]
            .sort((a, b) => b.spentPoisha - a.spentPoisha)
            .map((h) => ({ id: h.name, label: h.name, value: h.spentPoisha }))}
          formatValue={formatTakaCompact}
          centerLabel="spent"
          empty={<ChartEmpty text="Spending by budget head appears here." />}
          error={<ChartError onRetry={onRetry} />}
        />
      </div>
      <FundGauges funds={data.funds} />
    </div>
  );
}

/** One ring per fund: how much of the agreed amount is spent. Red over 100%, amber from 90%. */
function FundGauges({ funds }: { funds: FinanceOverview["funds"] }) {
  return (
    <figure className="bb-chart m-0 min-w-0">
      <figcaption className="mb-2">
        <span className="bb-label standard:text-[14px] standard:text-text">Budget used by fund</span>
      </figcaption>
      {funds.length === 0 ? (
        <ChartEmpty text="Each fund's budget used appears here." />
      ) : (
        <div className="flex flex-wrap justify-around gap-6">
          {funds.map((fund) => {
            const pct = fund.totalPoisha > 0 ? (fund.spentPoisha / fund.totalPoisha) * 100 : 0;
            return (
              <Gauge
                key={fund.id}
                value={pct}
                label={fund.name}
                unit="used"
                tone={pct > 100 ? "danger" : pct >= 90 ? "attention" : "accent"}
              />
            );
          })}
        </div>
      )}
    </figure>
  );
}
