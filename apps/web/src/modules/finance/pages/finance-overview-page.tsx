"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Banknote, CircleAlert, CircleCheck, Landmark, Plus, ReceiptText, Wallet } from "lucide-react";
import type { FinanceOverview } from "@big-brain/types";
import { formatTaka, formatTakaCompact } from "@big-brain/shared";
import { Button, MiniBars, MiniSplit, StatCard, StatusTag, useToast } from "@big-brain/ui";
import { api } from "@/shared/api/client";
import { useResource } from "@/shared/data/use-resource";
import { routes } from "@/shared/nav/routes";
import { ENTITY_FILTER_OPTIONS, useEntityFilter } from "@/shell/entity-filter";
import { PageHeader, usePageTitle } from "@/shell/page-header";
import { NoAccess, PageError, RequireLevel } from "@/shell/states";
import { Charts } from "../components/finance-charts";
import { FundFormModal } from "../components/fund-form-modal";
import { MonthStatusPanel } from "../components/month-status-panel";
import { PortfolioTable } from "../components/portfolio-table";
import { ProjectSpendingPanel } from "../components/project-spending-panel";
import { monthOnly, monthShort, percentChange } from "../lib/finance-view";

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

function HeaderLinks({ onNewGrant }: { onNewGrant?: () => void }) {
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
      {onNewGrant ? (
        <Button variant="solid" icon={Plus} onClick={onNewGrant}>
          New grant
        </Button>
      ) : null}
    </>
  );
}

function Overview() {
  const router = useRouter();
  const { entity } = useEntityFilter();
  const overview = useResource(() => api.finance.overview({ entity }), [entity]);
  const { toast } = useToast();
  const [adding, setAdding] = useState(false);
  // After closing or reopening a month, keep the page in place while the numbers reload.
  const last = useRef<FinanceOverview | null>(null);
  if (overview.status === "ready") last.current = overview.data;
  if (overview.status === "error" || last.current?.entity !== entity) last.current = overview.status === "ready" ? overview.data : null;
  const entityName = ENTITY_FILTER_OPTIONS.find((o) => o.value === entity)?.label ?? "All";
  const description = entity === "all" ? "All funds for Company and Lab, combined." : `Funds tagged ${entityName}. Change the entity in the toolbar.`;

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

  return (
    <>
      <PageHeader title="Finance" description={description} actions={<HeaderLinks onNewGrant={() => setAdding(true)} />} />
      <div className="flex flex-col gap-6">
        <Stats data={data} />
        {/* Income and expense sits right under the KPI cards, above the portfolio. */}
        <Charts data={data} onRetry={overview.reload} />
        <PortfolioTable funds={data?.funds ?? null} />
        <ProjectSpendingPanel data={data} />
        {data ? (
          <MonthStatusPanel months={data.months} onChanged={overview.reload} />
        ) : null}
      </div>
      <FundFormModal
        open={adding}
        fund={null}
        onClose={() => setAdding(false)}
        onSaved={(fund) => {
          setAdding(false);
          toast({ tone: "success", icon: Landmark, title: `${fund.name} added`, description: "Add its expenses in the register." });
          router.push(routes.fund(fund.id));
        }}
      />
    </>
  );
}

/** Four cards in one row on wide screens, two by two on tablets, stacked on phones. */
const STATS_GRID = "grid grid-cols-1 items-stretch gap-3 sm:grid-cols-2 sm:gap-4 xl:grid-cols-4 [&>*]:min-w-0";

/** The KPI row, built like the Dashboard summary: icon, figure, a footer tag and a small chart at the foot. */
function Stats({ data }: { data: FinanceOverview | null }) {
  if (!data) {
    return (
      <section aria-label="Summary" className={STATS_GRID}>
        <StatCard label="Balance" value="" loading icon={Wallet} />
        <StatCard label="Received" value="" loading icon={Landmark} />
        <StatCard label="Spent this month" value="" loading icon={ReceiptText} />
        <StatCard label="Waiting for approval" value="" loading icon={CircleAlert} />
      </section>
    );
  }
  const current = data.months.at(-1)?.month;
  const previous = data.months.at(-2)?.month;
  const change = percentChange(data.spentThisMonthPoisha, data.spentLastMonthPoisha);
  const months = data.months;
  const last = months.length - 1;
  const left = Math.max(0, data.receivedPoisha - data.spentPoisha);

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
                  { id: "spent", label: "Spent", value: Math.round(data.spentPoisha / 100), tone: "attention" as const },
                  { id: "left", label: "Left", value: Math.round(left / 100), tone: "success" },
                ]}
                // The parts are whole taka: the tooltip writes them as money.
                formatValue={(taka) => formatTakaCompact(taka * 100)}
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
              formatValue={formatTakaCompact}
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
              formatValue={formatTakaCompact}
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
        href={routes.approvals}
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
    </section>
  );
}
