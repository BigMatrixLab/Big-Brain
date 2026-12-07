"use client";

import type { CSSProperties } from "react";
import { CircleAlert, RotateCcw, Wallet } from "lucide-react";
import { formatTaka, formatTakaCompact } from "@big-brain/shared";
import { BarChart, Button, DonutChart, LineChart, StackedBar } from "@big-brain/ui";
import { Specimen, States } from "../specimen";

const thousands = (poisha: number) => String(Math.round(poisha / 100_000));
const taka = (n: number) => n * 100;

const MONTHS = ["Jun", "Jul", "Aug", "Sep", "Oct", "Nov"];
const MONTHS_FULL = ["June 2026", "July 2026", "August 2026", "September 2026", "October 2026", "November 2026"];
const ACTUAL = [120_000, 165_000, 150_000, 230_000, 262_000, 290_000].map(taka);
const PLAN = [135_000, 142_000, 150_000, 160_000, 170_000, 175_000].map(taka);

const HEADS = [
  { id: "salary", label: "Salary", value: taka(291_000) },
  { id: "travel", label: "Travel", value: taka(52_000) },
  { id: "equipment", label: "Equipment", value: taka(320_000) },
  { id: "other", label: "Other", value: taka(18_000) },
];

const FLOW = [
  { id: "sep", label: "Sep", values: [taka(410_000), taka(230_000)] },
  { id: "oct", label: "Oct", values: [taka(380_000), taka(262_000)] },
  { id: "nov", label: "Nov", values: [taka(455_000), taka(290_000)] },
];

function ErrorNote({ title }: { title: string }) {
  return (
    <div
      className="bb-alert min-w-0"
      role="alert"
      style={{ "--tone": "var(--danger)", "--tone-dim": "var(--danger-soft)" } as CSSProperties}
    >
      <CircleAlert className="bb-ico" aria-hidden />
      <div className="bb-alert__body">
        <div className="bb-alert__title">{title}</div>
        <div className="bb-alert__text">The connection dropped. Try again in a moment.</div>
        <div className="bb-alert__actions mt-2">
          <Button variant="secondary" size="sm" icon={RotateCcw}>
            Retry
          </Button>
        </div>
      </div>
    </div>
  );
}

function EmptyNote({ text }: { text: string }) {
  return (
    <div className="bb-empty min-w-0 py-4">
      <span className="bb-empty__icon">
        <Wallet className="bb-ico" aria-hidden />
      </span>
      <h4 className="bb-empty__title m-0">No spending yet</h4>
      <span className="bb-empty__text">{text}</span>
    </div>
  );
}

// Specimens for packages/ui/src/charts. Each component in every state from its README.
export default function ChartsSection() {
  return (
    <>
      <Specimen name="LineChart" note="design/components/standard/LineChart">
        <States label="Actual against plan (Tab in, then arrow keys)">
          <LineChart
            className="w-full"
            title="Monthly spending, BDT thousands"
            labels={MONTHS}
            fullLabels={MONTHS_FULL}
            series={[
              { id: "actual", label: "Actual", values: ACTUAL },
              { id: "plan", label: "Plan", values: PLAN },
            ]}
            formatValue={formatTaka}
            formatTick={thousands}
            summary={`Spending rose from ${formatTakaCompact(ACTUAL[0] ?? 0)} in June to ${formatTakaCompact(ACTUAL[5] ?? 0)} in November, above plan since September.`}
          />
        </States>
        <States label="One series with a missing month">
          <LineChart
            className="w-full"
            title="Log Book entries per week"
            labels={["W42", "W43", "W44", "W45", "W46", "W47"]}
            series={[{ id: "entries", label: "Entries", values: [11, 12, null, 10, 12, 4] }]}
            summary="Between 10 and 12 entries a week; week 44 has no data and week 47 is still open."
          />
        </States>
        <div className="grid gap-4 md:grid-cols-3">
          <States label="Loading">
            <LineChart
              className="w-full"
              title="Monthly spending, BDT thousands"
              labels={[]}
              series={[]}
              summary="Loading"
              status="loading"
            />
          </States>
          <States label="Empty">
            <LineChart
              className="w-full"
              title="Monthly spending, BDT thousands"
              labels={MONTHS}
              series={[{ id: "actual", label: "Actual", values: MONTHS.map(() => null) }]}
              summary="No spending recorded"
              empty={<EmptyNote text="Paid expenses for this fund appear here by month." />}
            />
          </States>
          <States label="Error">
            <LineChart
              className="w-full"
              title="Monthly spending, BDT thousands"
              labels={[]}
              series={[]}
              summary="Could not load"
              status="error"
              error={<ErrorNote title="Could not load spending" />}
            />
          </States>
        </div>
      </Specimen>

      <Specimen name="BarChart" note="design/components/standard/BarChart">
        <States label="Sorted by value (Tab in, then arrow keys)">
          <BarChart
            className="w-full"
            title="Spent by budget head, BDT thousands"
            data={HEADS}
            formatValue={formatTaka}
            formatBarLabel={thousands}
          />
        </States>
        <States label="Grouped, natural order">
          <BarChart
            className="w-full"
            title="Income and expenses, BDT thousands"
            data={FLOW}
            series={[
              { id: "income", label: "Income" },
              { id: "expenses", label: "Expenses" },
            ]}
            sortByValue={false}
            formatValue={formatTaka}
            formatBarLabel={thousands}
          />
        </States>
        <div className="grid gap-4 md:grid-cols-3">
          <States label="Loading">
            <BarChart className="w-full" title="Spent by budget head, BDT thousands" data={[]} status="loading" />
          </States>
          <States label="Empty">
            <BarChart
              className="w-full"
              title="Spent by budget head, BDT thousands"
              data={[]}
              empty={<EmptyNote text="Spending by budget head appears once an expense is paid." />}
            />
          </States>
          <States label="Error">
            <BarChart
              className="w-full"
              title="Spent by budget head, BDT thousands"
              data={[]}
              status="error"
              error={<ErrorNote title="Could not load budget heads" />}
            />
          </States>
        </div>
      </Specimen>

      <Specimen name="DonutChart" note="packages/ui/src/charts/donut-chart.tsx">
        <div className="grid gap-4 lg:grid-cols-2">
          <States label="Plain parts (Tab in, then arrow keys)">
            <DonutChart
              className="w-full"
              title="Share of spending by budget head"
              data={HEADS}
              formatValue={formatTakaCompact}
              centerLabel="spent"
            />
          </States>
          <States label="Parts with a meaning">
            <DonutChart
              className="w-full"
              title="Projects by status"
              centerLabel="projects"
              data={[
                { id: "on", label: "On track", value: 6, tone: "success" },
                { id: "risk", label: "At risk", value: 2, tone: "attention" },
                { id: "behind", label: "Behind", value: 1, tone: "danger" },
              ]}
            />
          </States>
        </div>
      </Specimen>

      <Specimen name="StackedBar" note="packages/ui/src/charts/stacked-bar.tsx">
        <States label="Log Book, this week against last week">
          <StackedBar
            className="w-full"
            title="Log Book, people"
            series={[
              { id: "submitted", label: "Submitted", tone: "success" },
              { id: "late", label: "Late", tone: "attention" },
              { id: "missing", label: "Missing", tone: "danger" },
              { id: "open", label: "Open", tone: "muted" },
            ]}
            rows={[
              { id: "this", label: "This week", values: [4, 0, 0, 6], total: 10 },
              { id: "last", label: "Last week", values: [7, 1, 2, 0], total: 10 },
            ]}
          />
        </States>
        <States label="Money: one continuous bar per row (hover a part)">
          <StackedBar
            className="w-full"
            title="Spending by category"
            formatValue={formatTakaCompact}
            series={[
              { id: "salary", label: "Salary" },
              { id: "equipment", label: "Equipment" },
              { id: "travel", label: "Travel" },
              { id: "other", label: "Other" },
            ]}
            rows={[
              { id: "lab", label: "Lab", values: [taka(1_820_000), taka(640_000), taka(210_000), taka(95_000)] },
              { id: "company", label: "Company", values: [taka(2_400_000), taka(380_000), taka(160_000), taka(220_000)] },
            ]}
          />
        </States>
      </Specimen>
    </>
  );
}
