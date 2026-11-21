"use client";

import { useState } from "react";
import Link from "next/link";
import { Banknote, ChevronLeft, ChevronRight, CircleAlert, Lock, RotateCcw, Users, Wallet } from "lucide-react";
import type { PayrollBulkResult, PayrollRow } from "@big-brain/types";
import { dhakaDayKey, PAYROLL_PAYSLIP_CHUNK } from "@big-brain/shared";
import { Alert, Button, EmptyState, IconButton, StatCard, formatTakaExact, useToast } from "@big-brain/ui";
import { api } from "@/shared/api/client";
import { useResource } from "@/shared/data/use-resource";
import { routes } from "@/shared/nav/routes";
import { PageHeader, usePageTitle } from "@/shell/page-header";
import { NoAccess, RequireLevel } from "@/shell/states";
import { PaySalaryModal } from "../components/pay-salary-modal";
import { PayrollTable } from "../components/payroll-table";
import { useQueryParams } from "../components/use-query-param";
import { monthLabel, monthOf } from "../lib/finance-view";
import { bulkSummary, chunk, mergeResults, payableRows, payrollMonth, payslipReadyRows, shiftMonth } from "../lib/payroll-view";

const CRUMBS = [{ label: "Finance", href: routes.finance }];

/** Payroll (finance v2 plan, section 4). Superadmin only; the API enforces it too. */
export default function PayrollPage() {
  return (
    <RequireLevel level="superadmin" fallback={<PayrollNoAccess />}>
      <Payroll />
    </RequireLevel>
  );
}

function PayrollNoAccess() {
  usePageTitle("Payroll", { breadcrumbs: CRUMBS });
  return (
    <NoAccess>
      Payroll is limited to Superadmins. You can see your own pay under{" "}
      <Link className="bb-link" href={routes.salary}>
        My salary
      </Link>
      .
    </NoAccess>
  );
}

function Payroll() {
  const { toast } = useToast();
  const [params, updateParams] = useQueryParams();
  const current = monthOf(dhakaDayKey(Date.now()));
  const month = payrollMonth(params.get("month"), current);
  const payroll = useResource(() => api.payroll.payroll(month), [month]);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [paying, setPaying] = useState<PayrollRow[] | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const data = payroll.status === "ready" ? payroll.data : null;

  const goTo = (next: string) => {
    setSelected(new Set());
    updateParams({ month: next === current ? null : next });
  };

  const finish = (result: PayrollBulkResult, verb: "paid" | "payslips") => {
    const summary = bulkSummary(result, verb);
    toast({ tone: result.done.length === 0 ? "danger" : undefined, title: summary.title, description: summary.description });
    setSelected(new Set());
    payroll.reload();
  };

  const openPay = (rows: PayrollRow[]) => {
    const payable = payableRows(rows);
    if (payable.length === 0) {
      toast({ tone: "danger", title: "Nobody to mark paid", description: "The selected people are already paid or have no salary set." });
      return;
    }
    setPaying(payable);
  };

  const generate = async (rows: PayrollRow[]) => {
    const ready = payslipReadyRows(rows);
    if (ready.length === 0) {
      toast({ tone: "danger", title: "No payslips to generate", description: "Mark people paid first. People who already have a payslip are skipped." });
      return;
    }
    setBusyId(ready.length === 1 ? (ready[0]?.person.id ?? null) : "__bulk");
    const results: PayrollBulkResult[] = [];
    try {
      for (const part of chunk(ready, PAYROLL_PAYSLIP_CHUNK)) results.push(await api.payroll.generatePayslips({ month, userIds: part.map((r) => r.person.id) }));
      finish(mergeResults(results), "payslips");
    } catch (error) {
      toast({ tone: "danger", title: "Could not generate payslips", description: error instanceof Error ? error.message : undefined });
      if (results.length) payroll.reload();
    } finally {
      setBusyId(null);
    }
  };

  const t = data?.totals;
  const loading = payroll.status === "loading";

  return (
    <>
      <PageHeader
        title="Payroll"
        breadcrumbs={CRUMBS}
        description={`Salaries for ${monthLabel(month)}: mark them paid, charge them to a fund and issue payslips.`}
        actions={
          <div className="flex items-center gap-1" role="group" aria-label="Month">
            <IconButton label="Previous month" icon={ChevronLeft} variant="secondary" onClick={() => goTo(shiftMonth(month, -1))} />
            <span className="min-w-[9.5rem] text-center type-ui font-semibold text-text" aria-live="polite">
              {monthLabel(month)}
            </span>
            <IconButton label="Next month" icon={ChevronRight} variant="secondary" onClick={() => goTo(shiftMonth(month, 1))} />
            {month !== current ? (
              <Button variant="ghost" onClick={() => goTo(current)}>
                This month
              </Button>
            ) : null}
          </div>
        }
      />
      <div className="flex flex-col gap-5">
        {data?.locked ? (
          <Alert tone="info" icon={Lock} title={`${monthLabel(month)} is locked`}>
            {data.lockReason}{" "}
            <Link className="bb-link" href={routes.finance}>
              Open Finance to reopen it
            </Link>
            .
          </Alert>
        ) : null}
        {payroll.status !== "error" ? (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <StatCard label="Total payroll" icon={Wallet} loading={loading} value={t ? formatTakaExact(t.payrollPoisha) : ""} tabular footer={<span className="bb-muted">{t ? `${t.people} people with a salary` : ""}</span>} />
            <StatCard label="Paid" icon={Banknote} tone="success" loading={loading} value={t ? formatTakaExact(t.paidPoisha) : ""} tabular footer={<span className="bb-muted">{t ? `${t.paidCount} paid` : ""}</span>} />
            <StatCard label="Unpaid" icon={Users} loading={loading} value={t ? formatTakaExact(t.unpaidPoisha) : ""} tabular footer={<span className="bb-muted">{t ? `${t.people - t.paidCount} still to pay` : ""}</span>} />
          </div>
        ) : null}
        <PayrollTable
          payroll={data}
          loading={loading}
          selectedIds={selected}
          onSelectionChange={setSelected}
          onPay={openPay}
          onPayslip={(rows) => void generate(rows)}
          busyId={busyId}
          error={
            payroll.status === "error" ? (
              <EmptyState
                alert
                icon={CircleAlert}
                title="Could not load payroll"
                className="bb-empty--danger"
                action={
                  <Button icon={RotateCcw} onClick={payroll.reload}>
                    Retry
                  </Button>
                }
              >
                {payroll.error.message}
              </EmptyState>
            ) : undefined
          }
          empty={
            <EmptyState icon={Users} title={`Nobody on payroll for ${monthLabel(month)}`}>
              Active people appear here from the month they join. Set salaries on their People profile.
            </EmptyState>
          }
        />
        {busyId === "__bulk" ? <p className="bb-muted type-meta m-0">Issuing payslips, {PAYROLL_PAYSLIP_CHUNK} at a time...</p> : null}
      </div>
      <PaySalaryModal
        rows={paying}
        month={month}
        funds={data?.funds ?? []}
        onClose={() => setPaying(null)}
        onDone={(result) => {
          setPaying(null);
          finish(result, "paid");
        }}
      />
    </>
  );
}
