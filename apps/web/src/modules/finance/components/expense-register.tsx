"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { Lock, Pencil, Plus, SearchX, Trash2, Wallet, X } from "lucide-react";
import type { FinanceTransaction, FundSheet, TransactionStatus } from "@big-brain/types";
import { formatDayKey } from "@big-brain/shared";
import { Button, EmptyState, IconButton, Pagination, SegmentedControl, Select, Table, formatTakaExact, sortRows, type SortState, type TableColumn } from "@big-brain/ui";
import { routes } from "@/shared/nav/routes";
import { isLocked, monthLabel, monthOf } from "../lib/finance-view";
import { expenseSortKey, filterRegister, REGISTER_DEFAULT, REGISTER_STATUS_LABEL, registerTotals, statusOf, type RegisterFilter } from "../lib/fund-view";
import { RegisterStatus } from "./fund-badges";
import { ReceiptLink } from "./receipt-link";

const PAGE_SIZE = 20;
const STATUSES: TransactionStatus[] = ["approved", "pending", "planned", "void"];

export interface ExpenseRegisterProps {
  sheet: FundSheet;
  filter: RegisterFilter;
  onFilterChange: (next: RegisterFilter) => void;
  onAdd: () => void;
  onEdit: (t: FinanceTransaction) => void;
  onVoid: (t: FinanceTransaction) => void;
}

/** The grant sheet's expense register, with income one switch away. */
export function ExpenseRegister({ sheet, filter, onFilterChange, onAdd, onEdit, onVoid }: ExpenseRegisterProps) {
  const { fund, transactions, closedMonths } = sheet;
  const [sort, setSort] = useState<SortState>({ columnId: "id", direction: "ascending" });
  const [page, setPage] = useState(1);
  const setFilter = (patch: Partial<RegisterFilter>) => {
    onFilterChange({ ...filter, ...patch });
    setPage(1);
  };
  const rows = useMemo(() => filterRegister(transactions, filter), [transactions, filter]);
  const totals = registerTotals(rows);
  const months = useMemo(() => [...new Set(transactions.map((t) => monthOf(t.occurredOn)))].sort().reverse(), [transactions]);
  const filtered = filter.month !== "all" || filter.headId !== "all" || filter.status !== "all" || filter.direction !== "expense";
  const heads = [...fund.heads, ...sheet.summary.categories.filter((c) => c.removed).map((c) => ({ id: c.id, name: `${c.name} (removed)` }))];

  const columns: TableColumn<FinanceTransaction>[] = [
    { id: "id", header: "Expense ID", sortValue: expenseSortKey, cell: (t) => <span className="bb-mono whitespace-nowrap">{t.expenseNo ?? (t.direction === "income" ? "Income" : "No code")}</span> },
    {
      id: "date",
      header: "Date",
      sortValue: (t) => `${t.occurredOn}${t.createdAt}`,
      cell: (t) => (
        <span className="flex flex-col gap-1 whitespace-nowrap">
          {formatDayKey(t.occurredOn)}
          {isLocked(t.occurredOn, closedMonths) ? (
            <span className="bb-muted type-meta inline-flex items-center gap-1">
              <Lock className="bb-ico" aria-hidden />
              Closed month
            </span>
          ) : null}
        </span>
      ),
    },
    { id: "category", header: "Category", sortValue: (t) => t.budgetHeadName ?? "", cell: (t) => t.budgetHeadName ?? <span className="bb-muted">Income</span> },
    {
      id: "description",
      header: "Description",
      sortValue: (t) => t.description.toLowerCase(),
      cell: (t) => (
        <span className="flex min-w-[12rem] flex-col gap-1">
          <span className={t.voidedAt ? "text-text-muted line-through" : "text-text"}>{t.description}</span>
          {t.voidedAt ? <span className="bb-muted type-meta">Voided: {t.voidReason}</span> : null}
          {t.expenseRequestId ? (
            <Link className="bb-link type-meta" href={routes.expenseRequest(t.expenseRequestId)}>
              From an expense request
            </Link>
          ) : null}
        </span>
      ),
    },
    { id: "payee", header: "Vendor / payee", sortValue: (t) => t.counterparty ?? "", cell: (t) => t.counterparty ?? <span className="bb-muted">Not recorded</span> },
    {
      id: "amount",
      header: "Amount",
      numeric: true,
      sortValue: (t) => t.amountPoisha,
      cell: (t) => (
        <span className={`whitespace-nowrap ${t.voidedAt ? "text-text-muted line-through" : "text-text"}`}>
          {t.voidedAt ? <span className="bb-sr">Voided, not counted: </span> : null}
          {formatTakaExact(t.amountPoisha)}
        </span>
      ),
    },
    {
      id: "receipt",
      header: "Receipt ref",
      sortValue: (t) => t.receiptRef ?? "",
      cell: (t) =>
        t.receipt ? (
          <span className="flex flex-col gap-0.5 whitespace-nowrap">
            <span className="bb-mono">{t.receiptRef ?? "Receipt"}</span>
            <ReceiptLink transaction={t} />
          </span>
        ) : t.receiptRef ? (
          <span className="bb-mono">{t.receiptRef}</span>
        ) : (
          <span className="bb-muted">None</span>
        ),
    },
    { id: "status", header: "Status", sortValue: (t) => STATUSES.indexOf(statusOf(t)), cell: (t) => <RegisterStatus status={statusOf(t)} /> },
  ];
  const sortColumn = columns.find((c) => c.id === sort.columnId);
  const pageCount = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));
  const current = Math.min(page, pageCount);
  const pageRows = sortRows(rows, sortColumn?.sortValue, sort.direction).slice((current - 1) * PAGE_SIZE, current * PAGE_SIZE);
  const income = filter.direction === "income";

  return (
    <section aria-labelledby="register-heading" className="flex flex-col gap-3">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <h2 id="register-heading" className="bb-section m-0">
          {income ? "Income received" : "Grant expense register"}
        </h2>
        <div className="flex flex-wrap items-end gap-3">
          <SegmentedControl<RegisterFilter["direction"]>
            label="Show"
            value={filter.direction}
            onValueChange={(direction) => setFilter({ direction })}
            options={[
              { value: "expense", label: "Expenses" },
              { value: "income", label: "Income" },
              { value: "all", label: "All" },
            ]}
          />
          <Select label="Month" className="w-48" value={filter.month} onChange={(e) => setFilter({ month: e.target.value })} options={[{ value: "all", label: "All months" }, ...months.map((m) => ({ value: m, label: `${monthLabel(m)}${closedMonths.includes(m) ? " (closed)" : ""}` }))]} />
          <Select label="Category" className="w-44" value={filter.headId} onChange={(e) => setFilter({ headId: e.target.value })} options={[{ value: "all", label: "All categories" }, ...heads.map((h) => ({ value: h.id, label: h.name }))]} />
          <Select label="Status" className="w-36" value={filter.status} onChange={(e) => setFilter({ status: e.target.value as RegisterFilter["status"] })} options={[{ value: "all", label: "All statuses" }, ...STATUSES.map((s) => ({ value: s, label: REGISTER_STATUS_LABEL[s] }))]} />
          {filtered ? (
            <Button variant="ghost" size="sm" icon={X} onClick={() => setFilter(REGISTER_DEFAULT)}>
              Clear filters
            </Button>
          ) : null}
        </div>
      </div>
      <Table
        caption={`${income ? "Income" : "Expense register"} for ${fund.name}`}
        columns={columns}
        rows={pageRows}
        getRowId={(t) => t.id}
        sort={sort}
        onSortChange={(next) => {
          setSort(next);
          setPage(1);
        }}
        clientSort={false}
        rowActions={(t) =>
          t.voidedAt || isLocked(t.occurredOn, closedMonths) ? null : (
            <span className="inline-flex gap-1">
              <IconButton label={`Edit ${t.expenseNo ?? t.description}`} tooltip="Edit" icon={Pencil} size="sm" onClick={() => onEdit(t)} />
              <IconButton label={`Void ${t.expenseNo ?? t.description}`} tooltip="Void" icon={Trash2} size="sm" onClick={() => onVoid(t)} />
            </span>
          )
        }
        empty={
          transactions.length === 0 ? (
            <EmptyState
              icon={Wallet}
              title="No expenses yet"
              action={
                <Button icon={Plus} onClick={onAdd}>
                  Add expense
                </Button>
              }
            >
              Record each expense with its category, payee and receipt.
            </EmptyState>
          ) : (
            <EmptyState
              icon={SearchX}
              title="Nothing matches these filters"
              action={
                <Button icon={X} onClick={() => setFilter(REGISTER_DEFAULT)}>
                  Clear filters
                </Button>
              }
            >
              Try another month, category or status.
            </EmptyState>
          )
        }
      />
      {rows.length > PAGE_SIZE ? <Pagination page={current} pageSize={PAGE_SIZE} total={rows.length} onPageChange={setPage} /> : null}
      <div className="bb-panel bb-cut flex flex-wrap items-center justify-between gap-x-6 gap-y-2 px-4 py-3" role="group" aria-label="Totals for the rows shown">
        <span className="bb-muted type-meta">
          {totals.rows} {totals.rows === 1 ? "entry" : "entries"}
          {filtered ? ", filtered" : ""}. Void rows count for nothing.
        </span>
        <dl className="m-0 flex flex-wrap gap-x-6 gap-y-1">
          {filter.direction !== "income" ? (
            <>
              <div className="flex items-baseline gap-2">
                <dt className="bb-muted type-meta">Planned and pending</dt>
                <dd className="bb-mono m-0 tabular-nums text-text">{formatTakaExact(totals.waitingPoisha)}</dd>
              </div>
              <div className="flex items-baseline gap-2">
                <dt className="type-meta font-semibold text-text">Total expenses disbursed</dt>
                <dd className="bb-mono m-0 font-semibold tabular-nums text-text">{formatTakaExact(totals.disbursedPoisha)}</dd>
              </div>
            </>
          ) : null}
          {filter.direction !== "expense" ? (
            <div className="flex items-baseline gap-2">
              <dt className="bb-muted type-meta">Income received</dt>
              <dd className="bb-mono m-0 tabular-nums text-success">{formatTakaExact(totals.incomePoisha)}</dd>
            </div>
          ) : null}
        </dl>
      </div>
    </section>
  );
}
