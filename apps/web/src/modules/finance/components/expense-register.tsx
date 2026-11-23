"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { Lock, Pencil, Plus, ReceiptText, SearchX, Trash2, TrendingDown, TrendingUp, Wallet, X } from "lucide-react";
import type { ExpenseCategory, FinanceTransaction, FundSheet } from "@big-brain/types";
import { categoryOfHead, EXPENSE_CATEGORIES, EXPENSE_CATEGORY_LABEL, formatDayKey, formatTaka } from "@big-brain/shared";
import { Button, EmptyState, IconButton, LoadMoreBar, SegmentedControl, Select, StatusTag, Table, sortRows, type SortState, type TableColumn } from "@big-brain/ui";
import { routes } from "@/shared/nav/routes";
import { isLocked, sheetTotals } from "../lib/finance-view";
import { categoryLabel, expenseSortKey, registerStatus } from "../lib/fund-view";
import { ReceiptLink } from "./receipt-link";

/** Rows shown at first and added by each Load more (as on the Notifications page). */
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
  // How many rows are shown; Load more (or reaching the end of the card) adds PAGE_SIZE more.
  const [limit, setLimit] = useState(PAGE_SIZE);
  const setPage = (_first: 1) => setLimit(PAGE_SIZE);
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
    // Compact enough for a 1024px window: the expense ID sits over its date, the category under the
    // description with the vendor and a typed receipt ref, the receipt file is a paperclip button with Edit and Void, and a voided\n    // row says so under its amount. Paid (expenses) and Received (income) are the default, so they need no column.
    {
      id: "id",
      header: income ? "Date" : "Expense ID and date",
      sortValue: expenseSortKey,
      cell: (t) => (
        <span className="flex flex-col whitespace-nowrap">
          {t.expenseNo ? <span className="bb-mono">{t.expenseNo}</span> : income ? null : <span className="bb-muted">No code</span>}
          <span className={t.expenseNo || !income ? "bb-muted type-meta" : undefined}>{formatDayKey(t.occurredOn)}</span>
        </span>
      ),
    },
    {
      id: "description",
      header: "Description",
      sortValue: (t) => t.description.toLowerCase(),
      cell: (t) => (
        <span className={`flex min-w-[14rem] flex-col ${t.voidedAt ? "text-text-muted line-through" : "text-text"}`}>
          <span>
            {t.description}
            {t.expenseRequestId ? (
              <Link className="bb-link type-meta ml-2 no-underline" href={routes.expenseRequest(t.expenseRequestId)}>
                Request
              </Link>
            ) : null}
          </span>
          {categoryLabel(t) || t.counterparty || t.receiptRef ? <span className="bb-muted type-meta">{[categoryLabel(t), t.counterparty, t.receiptRef].filter(Boolean).join(" · ")}</span> : null}
        </span>
      ),
    },
    {
      id: "amount",
      header: "Amount",
      numeric: true,
      sortValue: (t) => t.amountPoisha,
      cell: (t) => (
        <span className="inline-flex flex-col items-end gap-1">
          <span className={`whitespace-nowrap ${t.voidedAt ? "text-text-muted line-through" : income ? "text-success" : "text-text"}`}>
            {t.voidedAt ? <span className="bb-sr">Voided, not counted: </span> : null}
            {formatTaka(t.amountPoisha)}
          </span>
          {registerStatus(t) === "voided" ? <StatusCell t={t} /> : null}
        </span>
      ),
    },
    // The receipt file as a paperclip, always visible; a narrow column named for screen readers only.
    {
      id: "receipt",
      header: "Receipt",
      hideHeader: true,
      width: "44px",
      cell: (t) => (t.receipt && !t.receiptRef ? <ReceiptLink transaction={t} compact /> : null),
    },
  ];

  const sortColumn = columns.find((c) => c.id === sort.columnId);
  const shown = Math.min(limit, rows.length);
  const pageRows = sortRows(rows, sortColumn?.sortValue, sort.direction).slice(0, shown);
  const hasMore = shown < rows.length;
  const loadMore = () => setLimit((n) => n + PAGE_SIZE);
  const title = income ? "Income register" : "Expense register";

  return (
    <section aria-labelledby="register-heading" className="bb-register flex min-w-0 flex-col gap-3">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <h2 id="register-heading" className="bb-section m-0 fui:sr-only">
          {title}
        </h2>
      </div>
      {/* Expenses or Income as tabs (as on the Notifications page), the category filter at the end of the same row. */}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <SegmentedControl<Kind>
          look="tabs"
          label="Show"
          value={kind}
          onValueChange={(next) => {
            setKind(next);
            setPage(1);
          }}
          options={[
            { value: "expense", label: "Expenses", icon: TrendingDown },
            { value: "income", label: "Income", icon: TrendingUp },
          ]}
        />
        <div className="flex flex-wrap items-end gap-3">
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
        // Short: the page title names the fund, and FUI builds the card code from the last word.
        caption={title}
        meta={`${rows.length} ${rows.length === 1 ? "row" : "rows"}${filtered ? ` · ${EXPENSE_CATEGORY_LABEL[category as ExpenseCategory]}` : ""}`}
        // As on the Notifications page: the card keeps its usual height with the scroll arrow, and reaching
        // the end of the rows (scrolling or the arrow) loads the next 15 on its own; Load more does the same.
        // Not fit="viewport": low on a long page that would shrink the card to a sliver.
        onReachEnd={hasMore ? loadMore : undefined}
        footer={
          rows.length ? (
            <div className="flex flex-col gap-2">
              {/* The count and Load more as a strip inside the card, as on the Notifications page. */}
              <LoadMoreBar
                shown={shown}
                total={rows.length}
                noun={income ? "income rows" : "expenses"}
                next={Math.min(PAGE_SIZE, rows.length - shown)}
                hasMore={hasMore}
                onLoadMore={loadMore}
                icon={income ? TrendingUp : ReceiptText}
              />
              {/* FUI: the totals as tiles inside the card, like the Master funding portfolio (Standard keeps the bar below). */}
              <dl className="bb-tabletotals hidden fui:flex" aria-label="Totals for the rows shown">
                <div className="is-total">
                  <dt>{income ? "Income received" : filtered ? `${EXPENSE_CATEGORY_LABEL[category as ExpenseCategory]} total` : "Total disbursed"}</dt>
                  <dd>{formatTaka(income ? totals.incomePoisha : totals.expensePoisha)}</dd>
                </div>
              </dl>
            </div>
          ) : undefined
        }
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
      <div className="bb-panel bb-cut flex flex-wrap items-center justify-between gap-x-6 gap-y-1 px-4 py-2 type-ui fui:hidden" role="group" aria-label="Totals for the rows shown">
        <span className="bb-muted">{income ? "Income received" : filtered ? `${EXPENSE_CATEGORY_LABEL[category as ExpenseCategory]} total` : "Total expenses disbursed"}</span>
        <span className={`bb-mono font-semibold ${income ? "text-success" : "text-text"}`}>{formatTaka(income ? totals.incomePoisha : totals.expensePoisha)}</span>
      </div>
    </section>
  );
}
