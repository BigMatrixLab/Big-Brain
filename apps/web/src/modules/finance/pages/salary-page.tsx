"use client";

import { useMemo, useState } from "react";
import { Banknote, CircleAlert, CircleDashed, Lock, RotateCcw, Wallet } from "lucide-react";
import type { SalaryMonth } from "@big-brain/types";
import { formatDate, formatDayKey, formatTaka } from "@big-brain/shared";
import { Button, EmptyState, formatTakaExact, Note, SegmentedControl, StatCard, StatusTag, Table, type TableColumn } from "@big-brain/ui";
import { api } from "@/shared/api/client";
import { useResource } from "@/shared/data/use-resource";
import { PageHeader } from "@/shell/page-header";
import { PayslipSheet } from "../components/payslip-sheet";
import { useQueryParams } from "@/shared/nav/use-query-params";
import { monthLabel, salaryTotals, salaryYears } from "../lib/finance-view";

const columns: TableColumn<SalaryMonth>[] = [
  { id: "month", header: "Month", sortValue: (m) => m.month, firstSortDirection: "descending", cell: (m) => <span className="whitespace-nowrap font-semibold text-text">{monthLabel(m.month)}</span> },
  { id: "gross", header: "Gross", numeric: true, cellClassName: "max-sm:hidden", sortValue: (m) => m.grossPoisha, cell: (m) => formatTaka(m.grossPoisha) },
  { id: "deductions", header: "Deductions", numeric: true, cellClassName: "max-sm:hidden", sortValue: (m) => m.deductionsPoisha, cell: (m) => formatTaka(m.deductionsPoisha) },
  { id: "net", header: "Net pay", numeric: true, sortValue: (m) => m.netPoisha, cell: (m) => <span className="font-semibold">{formatTaka(m.netPoisha)}</span> },
  {
    id: "status",
    header: "Status",
    sortValue: (m) => m.status,
    cell: (m) =>
      m.status === "paid" ? (
        <span className="flex flex-col items-start gap-1">
          <StatusTag status="paid" />
          {m.paidOn ? <span className="bb-muted type-meta whitespace-nowrap">{formatDayKey(m.paidOn)}</span> : null}
        </span>
      ) : (
        <span className="flex flex-col items-start gap-1">
          <StatusTag status="pending" icon={CircleDashed} />
          <span className="bb-muted type-meta whitespace-nowrap">Paid early next month</span>
        </span>
      ),
  },
];

/** My salary (HANDOFF page 19). Everyone sees only their own months. */
export default function SalaryPage() {
  const [params, updateParams] = useQueryParams();
  const months = useResource(() => api.finance.mySalary(), []);
  const years = useMemo(() => (months.status === "ready" ? salaryYears(months.data) : []), [months.status, months.data]);
  const [chosenYear, setChosenYear] = useState<string | null>(null);
  const year = chosenYear && years.includes(chosenYear) ? chosenYear : (years[0] ?? "");
  const rows = useMemo(() => (months.status === "ready" ? months.data.filter((m) => m.month.startsWith(year)) : []), [months.status, months.data, year]);
  const totals = salaryTotals(rows);
  const latestPaid = months.status === "ready" ? months.data.find((m) => m.status === "paid") : undefined;
  const openId = params.get("slip");

  const setSlip = (id: string | null) => updateParams({ slip: id });

  const loading = months.status === "loading";

  return (
    <>
      <PageHeader
        title="My salary"
        description={
          <span className="inline-flex items-center gap-1.5">
            <Lock className="bb-ico" aria-hidden />
            Private to you. Your monthly salary and when it was paid.
          </span>
        }
        actions={
          years.length > 1 ? (
            <SegmentedControl label="Year" value={year} onValueChange={setChosenYear} options={years.map((y) => ({ value: y, label: y }))} />
          ) : undefined
        }
      />
      <div className="flex flex-col gap-6">
        {months.status !== "error" ? (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <StatCard
              label={year ? `Paid in ${year}` : "Paid this year"}
              icon={Banknote}
              tone="success"
              loading={loading}
              value={formatTakaExact(totals.paidNetPoisha)}
              tabular
              footer={<span className="bb-muted">{totals.paidMonths === 1 ? "1 month" : `${totals.paidMonths} months`} paid, net</span>}
            />
            <StatCard
              label="Last payment"
              icon={Wallet}
              loading={loading}
              value={latestPaid ? formatTakaExact(latestPaid.netPoisha) : "None yet"}
              tabular
              footer={
                <span className="bb-muted">
                  {latestPaid?.paidOn ? `${monthLabel(latestPaid.month)}, paid ${formatDayKey(latestPaid.paidOn)}` : "Your first salary shows here once it is paid."}
                </span>
              }
            />
          </div>
        ) : null}
        <section aria-labelledby="salary-months" className="flex flex-col gap-3">
          {/* Standard names it inside the card (title). */}
          <h2 id="salary-months" className="bb-section m-0 standard:hidden">
            {year ? `Months in ${year}` : "Months"}
          </h2>
          <Table
            caption={year ? `Salary months in ${year}` : "Salary months"}
            title={year ? `Months in ${year}` : "Months"}
            columns={columns}
            rows={rows}
            getRowId={(m) => m.id}
            onRowClick={(m) => setSlip(m.id)}
            defaultSort={{ columnId: "month", direction: "descending" }}
            status={loading ? "loading" : months.status === "error" ? "error" : "ready"}
            loadingRows={6}
            error={
              months.status === "error" ? (
                <EmptyState
                  alert
                  icon={CircleAlert}
                  title="Could not load your salary"
                  className="bb-empty--danger"
                  action={
                    <Button icon={RotateCcw} onClick={months.reload}>
                      Retry
                    </Button>
                  }
                >
                  {months.error.message}
                </EmptyState>
              ) : undefined
            }
            empty={
              <EmptyState icon={Banknote} title="No salary recorded yet">
                Each month's salary and payment status appears here once Finance records it.
              </EmptyState>
            }
          />
          {rows.length > 0 ? <Note>Open a month to see its payslip.</Note> : null}
        </section>
      </div>
      <PayslipSheet id={openId} onClose={() => setSlip(null)} />
    </>
  );
}
