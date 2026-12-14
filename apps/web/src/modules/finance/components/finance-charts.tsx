"use client";

import { CircleAlert, RotateCcw, TrendingUp, Wallet } from "lucide-react";
import type { FinanceOverview } from "@big-brain/types";
import { formatTaka, formatTakaCompact } from "@big-brain/shared";
import { Button, EmptyState, LineChart, LoadingRegion, Panel, Skeleton } from "@big-brain/ui";
import { monthLabel, monthOnly, monthShort } from "../lib/finance-view";

// The Finance overview chart: income and expense by month.

/** Chart ticks in thousands of taka. */
const thousands = (poisha: number) => `${Math.round(poisha / 100_000)}k`;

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

/** Income and expense by month: the one chart the overview keeps. Spending by category lives in Spending by project. */
export function Charts({ data, onRetry }: { data: FinanceOverview | null; onRetry: () => void }) {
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

  // The chart measures its width when it mounts, so mount it only once data is here.
  if (!data) {
    return (
      <LoadingRegion label="Loading the chart">
        <Skeleton shape="block" height={300} />
      </LoadingRegion>
    );
  }

  const net = totalIncome - totalExpense;
  const range =
    first && last ? (
      <>
        {monthShort(first.month)} to {monthShort(last.month)}
        <span className="max-sm:hidden">, {monthOnly(last.month)} so far</span>
      </>
    ) : (
      "By month"
    );

  return (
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
  );
}
