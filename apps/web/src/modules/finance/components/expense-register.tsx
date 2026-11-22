"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { Lock, Pencil, Plus, SearchX, Trash2, TrendingUp, Wallet, X } from "lucide-react";
import type { ExpenseCategory, FinanceTransaction, FundSheet } from "@big-brain/types";
import { categoryOfHead, EXPENSE_CATEGORIES, EXPENSE_CATEGORY_LABEL, formatDayKey, formatTaka } from "@big-brain/shared";
import { Button, EmptyState, IconButton, Pagination, SegmentedControl, Select, StatusTag, Table, sortRows, type SortState, type TableColumn } from "@big-brain/ui";
import { routes } from "@/shared/nav/routes";
import { isLocked, sheetTotals } from "../lib/finance-view";
import { categoryLabel, expenseSortKey, registerStatus } from "../lib/fund-view";
import { ReceiptLink } from "./receipt-link";

const PAGE_SIZE = 15;

type Kind = "expense" | "income";

function StatusCell({ t }: { t: FinanceTransaction }) {
  const status = registerStatus(t);
  if (status === "voided")
    return (
      <StatusTag tone="neutral" icon={Trash2}>
        Voided
      </StatusTag>
    );
  if (status === "received")
    return (
      <StatusTag tone="done" icon={TrendingUp}>
        Received
      </StatusTag>
    );
  return <StatusTag status="paid" />;
}

/**
 * The expense register, like the finance sheet's: Expense ID, Date, Category, Description,
 * Vendor / payee, Amount, Receipt ref and Status. Two controls: Expenses or Income, and a category.
 */
export function ExpenseRegister({
  sheet,
  category,
  onCategoryChange,
  onAdd,
  onEdit,
  onVoid,
}: {
  sheet: FundSheet;
  category: "all" | ExpenseCategory;
  onCategoryChange: (category: "all" | ExpenseCategory) => void;
  onAdd: (kind: "expense" | "income") => void;
  onEdit: (t: FinanceTransaction) => void;
  onVoid: (t: FinanceTransaction) => void;
}) {
  const { fund, transactions, closedMonths } = sheet;
  const [kind, setKind] = useState<Kind>("expense");
  const [sort, setSort] = useState<SortState>({ columnId: "id", direction: "descending" });
  const [page, setPage] = useState(1);
  const income = kind === "income";

  const rows = useMemo(
    () => transactions.filter((t) => t.direction === kind && (income || category === "all" || categoryOfHead(t.budgetHeadName) === category)),
    [transactions, kind, income, category],
  );
  const totals = sheetTotals(rows);
  const filtered = !income && category !== "all";
  const clear = () => {
    onCategoryChange("all");
    setPage(1);
  };

  const columns: TableColumn<FinanceTransaction>[] = [
    {
      id: "id",
      header: "Expense ID",
      sortValue: expenseSortKey,
      cell: (t) => (t.expenseNo ? <span className="bb-mono whitespace-nowrap">{t.expenseNo}</span> : <span className="bb-muted">{income ? "Income" : "No code"}</span>),
    },
    { id: "date", header: "Date", sortValue: (t) => `${t.occurredOn}${t.createdAt}`, firstSortDirection: "descending", cell: (t) => <span className="whitespace-nowrap">{formatDayKey(t.occurredOn)}</span> },
    { id: "category", header: "Category", sortValue: (t) => categoryLabel(t) ?? "", cell: (t) => categoryLabel(t) ?? <span className="bb-muted">Income</span> },
    {
      id: "description",
      header: "Description",
      sortValue: (t) => t.description.toLowerCase(),
      cell: (t) => (
        <span className={`inline-flex min-w-[12rem] flex-wrap items-baseline gap-x-2 ${t.voidedAt ? "text-text-muted line-through" : "text-text"}`}>
          {t.description}
          {t.expenseRequestId ? (
            <Link className="bb-link type-meta no-underline" href={routes.expenseRequest(t.expenseRequestId)}>
              Request
            </Link>
          ) : null}
        </span>
      ),
    },
    { id: "payee", header: income ? "Received from" : "Vendor / payee", sortValue: (t) => t.counterparty ?? "", cell: (t) => t.counterparty ?? <span className="bb-muted">-</span> },
    {
      id: "amount",
      header: "Amount",
      numeric: true,
      sortValue: (t) => t.amountPoisha,
      cell: (t) => (
        <span className={`whitespace-nowrap ${t.voidedAt ? "text-text-muted line-through" : income ? "text-success" : "text-text"}`}>
          {t.voidedAt ? <span className="bb-sr">Voided, not counted: </span> : null}
          {formatTaka(t.amountPoisha)}
        </span>
      ),
    },
    {
      id: "receipt",
      header: "Receipt ref",
      sortValue: (t) => t.receiptRef ?? t.receipt?.name ?? "",
      // relative: the link's screen-reader text stays inside the cell, so it never widens the page on phones.
      cell: (t) => (
        <span className="relative inline-flex">
          {t.receiptRef ? <span className="bb-mono whitespace-nowrap">{t.receiptRef}</span> : t.receipt ? <ReceiptLink transaction={t} /> : <span className="bb-muted">-</span>}
        </span>
      ),
    },
    { id: "status", header: "Status", sortValue: (t) => registerStatus(t), cell: (t) => <StatusCell t={t} /> },
  ];

  const sortColumn = columns.find((c) => c.id === sort.columnId);
  const pageCount = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));
  const currentPage = Math.min(page, pageCount);
  const pageRows = sortRows(rows, sortColumn?.sortValue, sort.direction).slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);
  const title = income ? "Income register" : "Expense register";

  return (
    <section aria-labelledby="register-heading" className="flex min-w-0 flex-col gap-3">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <h2 id="register-heading" className="bb-section m-0">
          {title}
        </h2>
        <div className="flex flex-wrap items-end gap-3">
          <SegmentedControl<Kind>
            label="Show"
            value={kind}
            onValueChange={(next) => {
              setKind(next);
              setPage(1);
            }}
            options={[
              { value: "expense", label: "Expenses" },
              { value: "income", label: "Income" },
            ]}
          />
          {!income ? (
            <Select
              label="Category"
              className="w-48"
              value={category}
              onChange={(e) => {
                onCategoryChange(e.target.value as "all" | ExpenseCategory);
                setPage(1);
              }}
              options={[{ value: "all", label: "All categories" }, ...EXPENSE_CATEGORIES.map((c) => ({ value: c, label: EXPENSE_CATEGORY_LABEL[c] }))]}
            />
          ) : null}
        </div>
      </div>
      <Table
        caption={`${title} for ${fund.name}`}
        columns={columns}
        rows={pageRows}
        getRowId={(t) => t.id}
        sort={sort}
        onSortChange={(next) => {
          setSort(next);
          setPage(1);
        }}
        clientSort={false}
        rowActions={(t) => {
          if (t.voidedAt) return null;
          if (isLocked(t.occurredOn, closedMonths)) {
            return <IconButton label="Closed month, reopen it to change this row" tooltip="Closed month" icon={Lock} size="sm" disabled />;
          }
          return (
            <span className="inline-flex gap-1">
              <IconButton label={`Edit ${t.expenseNo ?? t.description}`} tooltip="Edit" icon={Pencil} size="sm" onClick={() => onEdit(t)} />
              <IconButton label={`Void ${t.expenseNo ?? t.description}`} tooltip="Void" icon={Trash2} size="sm" onClick={() => onVoid(t)} />
            </span>
          );
        }}
        empty={
          filtered ? (
            <EmptyState
              icon={SearchX}
              title="No expenses in this category"
              action={
                <Button icon={X} onClick={clear}>
                  Show all categories
                </Button>
              }
            >
              Pick another category or show them all.
            </EmptyState>
          ) : (
            <EmptyState
              icon={Wallet}
              title={income ? "No income yet" : "No expenses yet"}
              action={
                <Button icon={Plus} onClick={() => onAdd(kind)}>
                  {income ? "Record money received" : "Add expense"}
                </Button>
              }
            >
              {income ? "Grant instalments and other money received appear here." : "Record every expense here, with its category, payee and receipt."}
            </EmptyState>
          )
        }
      />
      {rows.length > PAGE_SIZE ? <Pagination page={currentPage} pageSize={PAGE_SIZE} total={rows.length} onPageChange={setPage} /> : null}
      <div className="bb-panel bb-cut flex flex-wrap items-center justify-between gap-x-6 gap-y-1 px-4 py-2 type-ui" role="group" aria-label="Totals for the rows shown">
        <span className="bb-muted">{income ? "Income received" : filtered ? `${EXPENSE_CATEGORY_LABEL[category as ExpenseCategory]} total` : "Total expenses disbursed"}</span>
        <span className={`bb-mono font-semibold ${income ? "text-success" : "text-text"}`}>{formatTaka(income ? totals.incomePoisha : totals.expensePoisha)}</span>
      </div>
    </section>
  );
}
