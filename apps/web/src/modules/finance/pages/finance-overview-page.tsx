"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Banknote, CircleAlert, FileText, Landmark, Plus, ReceiptText, RotateCcw, Users, Wallet } from "lucide-react";
import type { FinanceOverview, FundStatusFilter, FundTagFilter } from "@big-brain/types";
import { formatTaka, formatTakaCompact } from "@big-brain/shared";
import { Alert, BarChart, Button, DonutChart, EmptyState, Gauge, LineChart, LoadingRegion, SegmentedControl, Skeleton, useToast } from "@big-brain/ui";
import { api } from "@/shared/api/client";
import { useResource } from "@/shared/data/use-resource";
import { routes } from "@/shared/nav/routes";
import { useViewer } from "@/shared/session/viewer";
import { ENTITY_FILTER_OPTIONS, useEntityFilter } from "@/shell/entity-filter";
import { PageHeader, usePageTitle } from "@/shell/page-header";
import { NoAccess, PageError, RequireLevel } from "@/shell/states";
import { FundFormModal } from "../components/fund-form-modal";
import { MonthStatusPanel } from "../components/month-status-panel";
import { CategoryBreakdown } from "../components/category-breakdown";
import { ExportMenu } from "../components/export-menu";
import { PortfolioKeyFigures } from "../components/portfolio-key-figures";
import { PortfolioTable } from "../components/portfolio-table";
import { useQueryParams } from "../components/use-query-param";
import { monthLabel, monthShort } from "../lib/finance-view";
import { filterPatch, parseStatusFilter, parseTagFilter } from "../lib/portfolio-view";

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

/** Finance overview as the funding portfolio (finance-v2-plan.md, section 3). Superadmin only. */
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

function HeaderLinks({ onNewFund, payroll }: { onNewFund?: () => void; payroll?: boolean }) {
  return (
    <>
      {onNewFund ? (
        <Button variant="solid" icon={Plus} onClick={onNewFund}>
          New fund
        </Button>
      ) : null}
      {payroll ? (
        <Link href={routes.payroll()} className="bb-btn bb-btn--secondary">
          <Users className="bb-ico" aria-hidden />
          View payroll
        </Link>
      ) : null}
      {payroll ? (
        <Link href={routes.financeDocuments} className="bb-btn bb-btn--secondary">
          <FileText className="bb-ico" aria-hidden />
          Documents
        </Link>
      ) : null}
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
  const [params, updateParams] = useQueryParams();
  const tag = parseTagFilter(params.get("tag"));
  const status = parseStatusFilter(params.get("status"));
  const isSuperadmin = useViewer().can("superadmin");
  const overview = useResource(() => api.finance.overview({ entity, tag, status }), [entity, tag, status]);
  const [creating, setCreating] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);
  const { toast } = useToast();
  // After closing or reopening a month, keep the page in place while the numbers reload.
  const last = useRef<FinanceOverview | null>(null);
  if (overview.status === "ready") last.current = overview.data;
  const stale = last.current !== null && (last.current.entity !== entity || last.current.tag !== tag || last.current.status !== status);
  if (overview.status === "error" || stale) last.current = overview.status === "ready" ? overview.data : null;
  const entityName = ENTITY_FILTER_OPTIONS.find((o) => o.value === entity)?.label ?? "All";
  const description = entity === "all" ? "The funding portfolio for Solutions and Lab, combined." : `Funds tagged ${entityName}. Change the entity in the toolbar.`;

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
  const filtered = tag !== "all" || status !== "all";
  const empty = (
    <EmptyState
      icon={Landmark}
      title={filtered ? "No funds match these filters" : "No funds yet"}
      headingLevel={3}
      action={
        filtered ? (
          <Button variant="secondary" onClick={() => updateParams({ tag: null, status: null })}>
            Show all funds
          </Button>
        ) : isSuperadmin ? (
          <Button icon={Plus} onClick={() => setCreating(true)}>
            New fund
          </Button>
        ) : undefined
      }
    >
      {filtered ? "Pick another tag or status to see the other funds." : "Grants, investment and client payments appear here once a Superadmin adds them."}
    </EmptyState>
  );

  return (
    <>
      <PageHeader title="Finance" description={description} actions={<HeaderLinks onNewFund={isSuperadmin ? () => setCreating(true) : undefined} payroll={isSuperadmin} />} />
      <FundFormModal
        open={creating}
        onClose={() => setCreating(false)}
        onSaved={(fund) => {
          setCreating(false);
          toast({ tone: "success", icon: Landmark, title: "Fund created", description: fund.name });
          router.push(routes.fund(fund.id));
        }}
      />
      <div className="flex flex-col gap-6">
        {exportError ? (
          <Alert tone="danger" title="Export failed" onDismiss={() => setExportError(null)}>
            {exportError}
          </Alert>
        ) : null}
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex flex-wrap items-center gap-3" role="group" aria-label="Portfolio filters">
            <SegmentedControl<FundTagFilter>
              label="Show funds tagged"
              value={tag}
              onValueChange={(v) => updateParams(filterPatch("tag", v))}
              options={[
                { value: "all", label: "All" },
                { value: "lab_grant", label: "Lab grant" },
                { value: "company_fund", label: "Company fund" },
              ]}
            />
            <SegmentedControl<FundStatusFilter>
              label="Show funds by status"
              value={status}
              onValueChange={(v) => updateParams(filterPatch("status", v))}
              options={[
                { value: "all", label: "Any status" },
                { value: "active", label: "Active" },
                { value: "planned", label: "Planned" },
                { value: "closed", label: "Closed" },
              ]}
            />
          </div>
          {data && isSuperadmin ? (
            <div className="ml-auto">
              <ExportMenu target={{ kind: "overview", overview: data }} onError={setExportError} />
            </div>
          ) : null}
        </div>
        <PortfolioKeyFigures figures={data?.keyFigures ?? null} monthlySpent={data?.months.map((m) => m.expensePoisha)} />
        <section aria-labelledby="portfolio-heading" className="flex flex-col gap-3">
          <h2 id="portfolio-heading" className="bb-section m-0">
            Master funding portfolio
          </h2>
          <PortfolioTable rows={data?.portfolio.rows ?? []} total={data?.portfolio.total ?? null} loading={loading} empty={empty} />
          <p className="bb-muted type-meta m-0">Spent counts approved expenses only. Pending expenses show under the amount until they are approved.</p>
        </section>
        <section aria-labelledby="breakdown-heading" className="flex flex-col gap-3">
          <h2 id="breakdown-heading" className="bb-section m-0">
            Portfolio expense breakdown by category
          </h2>
          <CategoryBreakdown data={data?.categories ?? null} loading={loading} empty={empty} />
        </section>
        <section aria-labelledby="trends-heading" className="flex flex-col gap-3">
          <h2 id="trends-heading" className="bb-section m-0">
            Spending over time
          </h2>
          <Charts data={data} onRetry={overview.reload} />
        </section>
        {data ? <MonthStatusPanel months={data.months} onChanged={overview.reload} /> : null}
      </div>
    </>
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

/** Standard's hero figure over the line chart: the latest month's spending and the change from the month before. */
function spendingHeadline(months: FinanceOverview["months"]) {
  const last = months.at(-1);
  if (!last) return undefined;
  const prev = months.at(-2);
  let change: string | undefined;
  if (prev && prev.expensePoisha > 0) {
    const pct = Math.round(((last.expensePoisha - prev.expensePoisha) / prev.expensePoisha) * 100);
    change = pct === 0 ? `Same as ${monthShort(prev.month)}` : `${Math.abs(pct)}% ${pct > 0 ? "more" : "less"} than ${monthShort(prev.month)}`;
  }
  return { value: formatTakaCompact(last.expensePoisha), unit: `spent in ${monthShort(last.month)}`, change };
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
  const headline = spendingHeadline(months);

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
          headline={headline}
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
