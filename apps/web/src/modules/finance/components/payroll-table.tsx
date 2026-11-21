"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { Banknote, FileText, Stamp } from "lucide-react";
import type { Payroll, PayrollRow } from "@big-brain/types";
import { formatTaka } from "@big-brain/shared";
import { Button, StatusTag, Table, formatTakaExact, type TableColumn } from "@big-brain/ui";
import { routes } from "@/shared/nav/routes";
import { printRoute } from "@/modules/documents/lib/documents";
import { monthLabel } from "../lib/finance-view";
import { fundOptionLabel, paidText } from "../lib/payroll-view";

export interface PayrollTableProps {
  payroll: Payroll | null;
  loading: boolean;
  error?: ReactNode;
  empty: ReactNode;
  selectedIds: ReadonlySet<string>;
  onSelectionChange: (ids: Set<string>) => void;
  onPay: (rows: PayrollRow[]) => void;
  onPayslip: (rows: PayrollRow[]) => void;
  /** The row whose payslip is being generated. */
  busyId: string | null;
}

const ENTITY = { lab: "Lab", solutions: "Solutions" } as const;

function Muted({ children }: { children: ReactNode }) {
  return <span className="bb-muted">{children}</span>;
}

function PaidFrom({ row, payroll }: { row: PayrollRow; payroll: Payroll }) {
  const p = row.payment;
  if (p?.fund) {
    return (
      <span className="flex min-w-[9rem] max-w-[12rem] flex-col gap-0.5">
        <Link className="bb-link" href={routes.fund(p.fund.id)}>
          {p.fund.name}
        </Link>
        <span className="bb-muted type-meta">
          {p.budgetHeadName ?? "Salary"}
          {p.expenseNo ? <span className="bb-mono"> {p.expenseNo}</span> : null}
        </span>
      </span>
    );
  }
  if (p) return <Muted>No fund</Muted>;
  const suggested = payroll.funds.find((f) => f.fundId === row.suggestedFundId);
  return suggested ? (
    <span className="flex min-w-[9rem] max-w-[12rem] flex-col gap-0.5">
      <span>{fundOptionLabel(suggested)}</span>
      <span className="bb-muted type-meta">Suggested: RA on this grant</span>
    </span>
  ) : (
    <Muted>Optional</Muted>
  );
}

function Status({ row }: { row: PayrollRow }) {
  if (row.payment) {
    return (
      <span className="flex flex-col items-start gap-1">
        <StatusTag status="paid" />
        <span className="bb-muted type-meta">{paidText(row.payment)}</span>
      </span>
    );
  }
  if (row.monthlyPoisha === null) {
    return (
      <span className="flex flex-col items-start gap-1">
        <StatusTag status="missing">No salary</StatusTag>
        <Link className="bb-link type-meta" href={routes.person(row.person.id)}>
          Set it on the profile
        </Link>
      </span>
    );
  }
  return <StatusTag status="pending">Not paid</StatusTag>;
}

function Payslip({ row }: { row: PayrollRow }) {
  if (row.payslip) {
    return (
      <a className="bb-link inline-flex items-center gap-1.5 whitespace-nowrap" href={printRoute(row.payslip.documentId)} target="_blank" rel="noopener">
        <FileText className="bb-ico" aria-hidden />
        <span className="bb-mono">{row.payslip.reference ?? "Open"}</span>
      </a>
    );
  }
  return <Muted>{row.payment ? "Not generated" : "After payment"}</Muted>;
}

/** The month's payroll: one row per employee, selectable for the bulk actions, with a totals footer. */
export function PayrollTable({ payroll, loading, error, empty, selectedIds, onSelectionChange, onPay, onPayslip, busyId }: PayrollTableProps) {
  const locked = payroll?.locked ?? false;
  const columns: TableColumn<PayrollRow>[] = [
    {
      id: "person",
      header: "Employee and work email",
      sortValue: (r) => r.person.name,
      cell: (r) => (
        <span className="flex min-w-[11rem] flex-col gap-0.5">
          <Link className="bb-link font-semibold" href={routes.person(r.person.id)}>
            {r.person.name}
          </Link>
          <span className="bb-muted type-meta">{r.title ?? r.person.role.name}</span>
          <span className="type-meta text-text" title="Work email">
            {r.email}
          </span>
        </span>
      ),
    },
    { id: "entity", header: "Entity", sortValue: (r) => r.entityId, cell: (r) => ENTITY[r.entityId] },
    {
      id: "salary",
      header: "Monthly salary",
      numeric: true,
      sortValue: (r) => r.payment?.netPoisha ?? r.monthlyPoisha ?? -1,
      cell: (r) => (r.payment ? formatTakaExact(r.payment.netPoisha) : r.monthlyPoisha !== null ? formatTakaExact(r.monthlyPoisha) : <Muted>Not set</Muted>),
    },
    { id: "fund", header: "Paid from", sortValue: (r) => r.payment?.fund?.name ?? "", cell: (r) => (payroll ? <PaidFrom row={r} payroll={payroll} /> : null) },
    { id: "status", header: "Status", sortValue: (r) => (r.payment ? 2 : r.monthlyPoisha === null ? 0 : 1), cell: (r) => <Status row={r} /> },
    { id: "payslip", header: "Payslip", sortValue: (r) => r.payslip?.reference ?? "", cell: (r) => <Payslip row={r} /> },
    {
      id: "actions",
      header: "Actions",
      hideHeader: true,
      cell: (r) =>
        locked ? null : r.status === "not_paid" ? (
          r.monthlyPoisha !== null ? (
            <Button size="sm" variant="secondary" icon={Banknote} onClick={() => onPay([r])}>
              Mark paid
            </Button>
          ) : null
        ) : !r.payslip ? (
          <Button size="sm" variant="secondary" icon={Stamp} onClick={() => onPayslip([r])} busy={busyId === r.person.id} busyLabel="Issuing...">
            Generate payslip
          </Button>
        ) : null,
    },
  ];

  const t = payroll?.totals;
  return (
    <Table
      caption={payroll ? `Payroll, ${monthLabel(payroll.month)}` : "Payroll"}
      columns={columns}
      rows={payroll?.rows ?? []}
      getRowId={(r) => r.person.id}
      getRowLabel={(r) => `Select ${r.person.name}`}
      selectable={!locked}
      className="[&_td]:px-2.5! [&_th]:px-2.5!"
      selectedIds={selectedIds}
      onSelectionChange={onSelectionChange}
      bulkActions={(selected) => (
        <>
          <Button size="sm" variant="secondary" icon={Banknote} onClick={() => onPay(selected)}>
            Mark selected paid
          </Button>
          <Button size="sm" variant="secondary" icon={Stamp} onClick={() => onPayslip(selected)}>
            Generate payslips
          </Button>
        </>
      )}
      defaultSort={{ columnId: "person", direction: "ascending" }}
      status={loading ? "loading" : error ? "error" : "ready"}
      error={error}
      loadingRows={8}
      empty={empty}
      footer={
        t && payroll && payroll.rows.length > 0 ? (
          <dl className="m-0 flex flex-wrap gap-x-6 gap-y-1 px-4 py-3 type-ui" aria-label="Payroll totals">
            <div className="flex gap-2">
              <dt className="text-text-muted">Total payroll</dt>
              <dd className="bb-mono m-0 font-semibold tabular-nums text-text">{formatTaka(t.payrollPoisha)}</dd>
            </div>
            <div className="flex gap-2">
              <dt className="text-text-muted">Paid ({t.paidCount})</dt>
              <dd className="bb-mono m-0 tabular-nums text-text">{formatTaka(t.paidPoisha)}</dd>
            </div>
            <div className="flex gap-2">
              <dt className="text-text-muted">Unpaid ({t.people - t.paidCount})</dt>
              <dd className="bb-mono m-0 tabular-nums text-text">{formatTaka(t.unpaidPoisha)}</dd>
            </div>
          </dl>
        ) : undefined
      }
    />
  );
}
