"use client";

import { useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  Banknote,
  Download,
  Landmark,
  ListFilter,
  Lock,
  Paperclip,
  Pencil,
  PiggyBank,
  Plus,
  ReceiptText,
  SearchX,
  Trash2,
  TrendingDown,
  TrendingUp,
  Wallet,
  X,
} from "lucide-react";
import type { FinanceTransaction, FundSheet, TransactionDirection } from "@big-brain/types";
import { formatDate, formatTaka } from "@big-brain/shared";
import {
  Alert,
  Button,
  EmptyState,
  IconButton,
  Pagination,
  SegmentBar,
  SegmentedControl,
  Select,
  StatCard,
  StatusTag,
  Table,
  formatTakaExact,
  sortRows,
  useToast,
  type SortState,
  type TableColumn,
} from "@big-brain/ui";
import { api } from "@/shared/api/client";
import { useAction, useResource } from "@/shared/data/use-resource";
import { routes } from "@/shared/nav/routes";
import { PageHeader, usePageTitle } from "@/shell/page-header";
import { NoAccess, PageError, PageSkeleton, RequireLevel } from "@/shell/states";
import { TransactionModal } from "../components/transaction-modal";
import { VoidModal } from "../components/void-modal";
import {
  ALL_TRANSACTIONS,
  csvFileName,
  filterTransactions,
  isLocked,
  monthLabel,
  monthOf,
  remainingText,
  sheetTotals,
  signedAmount,
  type TransactionFilter,
} from "../lib/finance-view";

const PAGE_SIZE = 15;

const FUND_TYPE: Record<string, string> = { grant: "Grant", client: "Client payment", investment: "Investment", internal: "Internal" };

/** Fund sheet (HANDOFF page 17). Superadmin only. */
export default function FundSheetPage() {
  return (
    <RequireLevel level="superadmin" fallback={<FundNoAccess />}>
      <FundSheetView />
    </RequireLevel>
  );
}

const FUND_CRUMBS = [{ label: "Finance", href: routes.finance }];

/** The no-access state is the page's only h1, so the header only sets the titles. */
function FundNoAccess() {
  usePageTitle("Fund", { breadcrumbs: FUND_CRUMBS });
  return (
    <NoAccess>
      Fund sheets are limited to Superadmins. You can still see{" "}
      <Link className="bb-link" href={routes.expenseRequests}>
        your expense requests
      </Link>
      .
    </NoAccess>
  );
}

function FundSheetView() {
  const params = useSearchParams();
  const id = params.get("id") ?? "";
  const sheet = useResource(() => api.finance.fund(id), [id]);
  // Keep showing the sheet while it reloads after a change, so filters and scroll stay put.
  const last = useRef<FundSheet | null>(null);
  if (sheet.status === "ready") last.current = sheet.data;
  if (sheet.status === "error" || last.current?.fund.id !== id) last.current = sheet.status === "ready" ? sheet.data : null;
  const shown = last.current;

  if (!id) {
    return (
      <>
        <PageHeader title="Fund" breadcrumbs={[{ label: "Finance", href: routes.finance }]} />
        <PageError error={{ code: "not_found", message: "No fund was named in the link. Open a fund from Finance." }} />
      </>
    );
  }
  if (sheet.status === "loading" && !shown) {
    return (
      <>
        <PageHeader title="Fund" breadcrumbs={[{ label: "Finance", href: routes.finance }]} />
        <PageSkeleton label="Loading the fund sheet" />
      </>
    );
  }
  if (sheet.status === "error") {
    if (sheet.error.code === "forbidden") return <FundNoAccess />;
    return (
      <>
        <PageHeader title="Fund" breadcrumbs={[{ label: "Finance", href: routes.finance }]} />
        <PageError error={sheet.error} onRetry={sheet.reload} title="Could not load this fund" />
      </>
    );
  }
  if (!shown) return null;
  return <Sheet sheet={shown} reload={sheet.reload} initialHead={params.get("head") ?? "all"} />;
}

function Sheet({ sheet, reload, initialHead }: { sheet: FundSheet; reload: () => void; initialHead: string }) {
  const { fund, transactions, closedMonths } = sheet;
  const { toast } = useToast();
  const [filter, setFilterState] = useState<TransactionFilter>({ ...ALL_TRANSACTIONS, headId: fund.heads.some((h) => h.id === initialHead) ? initialHead : "all" });
  const setFilter = (next: TransactionFilter | ((f: TransactionFilter) => TransactionFilter)) => {
    setFilterState(next);
    setPage(1);
  };
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<FinanceTransaction | null>(null);
  const [voiding, setVoiding] = useState<FinanceTransaction | null>(null);
  const projects = useResource(() => api.finance.requestFormOptions().then((o) => o.projects), []);
  const [exportFund, exportState] = useAction(() => api.finance.exportFund(fund.id));
  const [exportError, setExportError] = useState<string | null>(null);

  const rows = useMemo(() => filterTransactions(transactions, filter), [transactions, filter]);
  const totals = sheetTotals(rows);
  const [sort, setSort] = useState<SortState>({ columnId: "date", direction: "descending" });
  const [page, setPage] = useState(1);
  const pageCount = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));
  const currentPage = Math.min(page, pageCount);
  const months = useMemo(() => [...new Set(transactions.map((t) => monthOf(t.occurredOn)))].sort().reverse(), [transactions]);
  const filtered = filter.month !== "all" || filter.headId !== "all" || filter.direction !== "all";
  const projectList = projects.status === "ready" ? projects.data : [];

  const download = async () => {
    setExportError(null);
    const result = await exportFund();
    if (!result) {
      setExportError("The export did not finish. Try again in a moment.");
      return;
    }
    const blob = new Blob(["﻿", result.csv], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = csvFileName(result.fileName);
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    toast({ tone: "success", icon: Download, title: "Fund sheet exported", description: `${result.fileName} is in your downloads.` });
  };

  const columns: TableColumn<FinanceTransaction>[] = [
    {
      id: "date",
      header: "Date",
      sortValue: (t) => `${t.occurredOn}${t.createdAt}`,
      firstSortDirection: "descending",
      cell: (t) => (
        <span className="flex flex-col gap-1 whitespace-nowrap">
          <span>{formatDate(`${t.occurredOn}T12:00:00+06:00`)}</span>
          {isLocked(t.occurredOn, closedMonths) ? (
            <span className="bb-muted type-meta inline-flex items-center gap-1">
              <Lock className="bb-ico" aria-hidden />
              Closed month
            </span>
          ) : null}
        </span>
      ),
    },
    {
      id: "type",
      header: "Type",
      sortValue: (t) => t.direction,
      cell: (t) => (
        <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
          {t.direction === "income" ? <TrendingUp className="bb-ico text-success" aria-hidden /> : <TrendingDown className="bb-ico text-text-muted" aria-hidden />}
          {t.direction === "income" ? "Income" : "Expense"}
        </span>
      ),
    },
    {
      id: "description",
      header: "Description",
      sortValue: (t) => t.description.toLowerCase(),
      cell: (t) => (
        <span className="flex min-w-[14rem] flex-col gap-1">
          <span className={t.voidedAt ? "text-text-muted line-through" : "text-text"}>{t.description}</span>
          <span className="bb-muted type-meta flex flex-wrap items-center gap-x-2 gap-y-1">
            {[t.counterparty, t.project?.name].filter(Boolean).join(" · ")}
            {t.receipt ? (
              <span className="inline-flex items-center gap-1">
                <Paperclip className="bb-ico" aria-hidden />
                <span className="bb-sr">Receipt </span>
                {t.receipt.name.length > 22 ? `${t.receipt.name.slice(0, 20)}...` : t.receipt.name}
              </span>
            ) : null}
            {t.expenseRequestId ? (
              <Link className="bb-link" href={routes.expenseRequest(t.expenseRequestId)}>
                Request
              </Link>
            ) : null}
          </span>
          {t.voidedAt ? (
            <span className="flex flex-wrap items-center gap-2">
              <StatusTag tone="neutral" icon={Trash2}>
                Voided
              </StatusTag>
              <span className="bb-muted type-meta">{t.voidReason}</span>
            </span>
          ) : null}
        </span>
      ),
    },
    {
      id: "head",
      header: "Budget head",
      sortValue: (t) => t.budgetHeadName ?? "",
      cell: (t) => t.budgetHeadName ?? <span className="bb-muted">None</span>,
    },
    {
      id: "by",
      header: "Entered by",
      sortValue: (t) => t.createdBy.name,
      cell: (t) => <span className="whitespace-nowrap">{t.createdBy.name}</span>,
    },
    {
      id: "amount",
      header: "Amount",
      numeric: true,
      sortValue: (t) => (t.direction === "income" ? t.amountPoisha : -t.amountPoisha),
      cell: (t) => (
        <span className={`whitespace-nowrap ${t.voidedAt ? "text-text-muted line-through" : t.direction === "income" ? "text-success" : "text-text"}`}>
          {t.voidedAt ? <span className="bb-sr">Voided, not counted: </span> : null}
          {signedAmount(t)}
        </span>
      ),
    },
  ];

  // Sort the whole list, then show one page, so sorting is never limited to the page on screen.
  const sortColumn = columns.find((c) => c.id === sort.columnId);
  const pageRows = sortRows(rows, sortColumn?.sortValue, sort.direction).slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);

  return (
    <>
      <PageHeader
        title={fund.name}
        breadcrumbs={[{ label: "Finance", href: routes.finance }]}
        description={`${fund.entityId === "lab" ? "Lab" : "Solutions"} · ${FUND_TYPE[fund.type] ?? fund.type} · ${fund.source} · ${formatDate(`${fund.startsOn}T12:00:00+06:00`)} to ${formatDate(`${fund.endsOn}T12:00:00+06:00`)}`}
        actions={
          <>
            <Button variant="secondary" icon={Download} onClick={download} busy={exportState.busy} busyLabel="Exporting...">
              Export CSV
            </Button>
            <Button variant="solid" icon={Plus} onClick={() => setAdding(true)}>
              Add transaction
            </Button>
          </>
        }
      />
      <div className="flex flex-col gap-6">
        {exportError ? (
          <Alert tone="danger" title="Export failed" onDismiss={() => setExportError(null)}>
            {exportError}
          </Alert>
        ) : null}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 2xl:grid-cols-4">
          <StatCard label="Agreed total" icon={Landmark} value={formatTakaExact(fund.totalPoisha)} tabular footer={<span className="bb-muted">{formatTakaExact(fund.totalPoisha - fund.receivedPoisha)} still to come</span>} />
          <StatCard label="Received" icon={Banknote} tone="success" value={formatTakaExact(fund.receivedPoisha)} tabular footer={<span className="bb-muted">Income not voided</span>} />
          <StatCard label="Spent" icon={ReceiptText} tone="attention" value={formatTakaExact(fund.spentPoisha)} tabular footer={<span className="bb-muted">Expenses not voided</span>} />
          <StatCard
            label="Balance"
            icon={Wallet}
            tone={fund.balancePoisha < 0 ? "danger" : "accent"}
            value={formatTakaExact(fund.balancePoisha)}
            tabular
            footer={<span className={fund.balancePoisha < 0 ? "text-danger" : "bb-muted"}>{fund.balancePoisha < 0 ? "Spent more than received" : "Received minus spent"}</span>}
          />
        </div>

        <section className="bb-panel bb-cut" aria-labelledby="heads-heading">
          <div className="bb-panel__head">
            <span className="flex items-center gap-2.5">
              <span className="bb-icon-tile bb-icon-tile--sm" aria-hidden>
                <PiggyBank className="bb-ico" aria-hidden />
              </span>
              <h2 id="heads-heading" className="bb-label m-0">
                Budget heads
              </h2>
            </span>
            <span className="bb-panel__meta">Spent of allocated</span>
          </div>
          {fund.heads.length === 0 ? (
            <EmptyState icon={PiggyBank} title="No budget heads yet">
              Add heads such as salary, equipment and travel to track spending against them.
            </EmptyState>
          ) : (
            <ul className="m-0 grid list-none grid-cols-1 gap-x-8 gap-y-5 p-4 pt-2 lg:grid-cols-2">
              {fund.heads.map((head) => (
                <li key={head.id} className="flex min-w-0 flex-col gap-2">
                  <SegmentBar label={head.name} used={head.spentPoisha} total={head.allocatedPoisha} money />
                  <span className="flex flex-wrap items-center justify-between gap-2">
                    <span className={head.remainingPoisha < 0 ? "type-meta font-semibold text-danger" : "bb-muted type-meta"}>{remainingText(head)}</span>
                    <Button
                      variant="ghost"
                      size="sm"
                      icon={ListFilter}
                      aria-pressed={filter.headId === head.id}
                      onClick={() => setFilter((f) => ({ ...f, headId: f.headId === head.id ? "all" : head.id }))}
                    >
                      {filter.headId === head.id ? "Showing below" : "Show entries"}
                    </Button>
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section aria-labelledby="txn-heading" className="flex flex-col gap-3">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <h2 id="txn-heading" className="bb-section m-0">
              Income and expenses
            </h2>
            <div className="flex flex-wrap items-end gap-3">
              <Select
                label="Month"
                className="w-56"
                value={filter.month}
                onChange={(event) => setFilter((f) => ({ ...f, month: event.target.value }))}
                options={[{ value: "all", label: "All months" }, ...months.map((m) => ({ value: m, label: `${monthLabel(m)}${closedMonths.includes(m) ? " (closed)" : ""}` }))]}
              />
              <Select
                label="Budget head"
                className="w-40"
                value={filter.headId}
                onChange={(event) => setFilter((f) => ({ ...f, headId: event.target.value }))}
                options={[{ value: "all", label: "All heads" }, ...fund.heads.map((h) => ({ value: h.id, label: h.name }))]}
              />
              <SegmentedControl<"all" | TransactionDirection>
                label="Type"
                value={filter.direction}
                onValueChange={(direction) => setFilter((f) => ({ ...f, direction }))}
                options={[
                  { value: "all", label: "All" },
                  { value: "income", label: "Income" },
                  { value: "expense", label: "Expense" },
                ]}
              />
              {filtered ? (
                <Button variant="ghost" size="sm" icon={X} onClick={() => setFilter(ALL_TRANSACTIONS)}>
                  Clear filters
                </Button>
              ) : null}
            </div>
          </div>
          <Table
            caption={`Transactions in ${fund.name}`}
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
                  <IconButton label={`Edit ${t.description}`} tooltip="Edit" icon={Pencil} size="sm" onClick={() => setEditing(t)} />
                  <IconButton label={`Void ${t.description}`} tooltip="Void" icon={Trash2} size="sm" onClick={() => setVoiding(t)} />
                </span>
              )
            }
            empty={
              transactions.length === 0 ? (
                <EmptyState
                  icon={Wallet}
                  title="No income or expenses yet"
                  action={
                    <Button icon={Plus} onClick={() => setAdding(true)}>
                      Add transaction
                    </Button>
                  }
                >
                  Record grant instalments, client payments and every expense here.
                </EmptyState>
              ) : (
                <EmptyState
                  icon={SearchX}
                  title="Nothing matches these filters"
                  action={
                    <Button icon={X} onClick={() => setFilter(ALL_TRANSACTIONS)}>
                      Clear filters
                    </Button>
                  }
                >
                  Try another month, head or type.
                </EmptyState>
              )
            }
          />
          {rows.length > PAGE_SIZE ? <Pagination page={currentPage} pageSize={PAGE_SIZE} total={rows.length} onPageChange={setPage} /> : null}
          <div className="bb-panel bb-cut flex flex-wrap items-center justify-between gap-x-6 gap-y-2 px-4 py-3" role="group" aria-label="Totals for the rows shown">
            <span className="bb-muted type-meta">
              {totals.counted} {totals.counted === 1 ? "entry" : "entries"}
              {totals.voided ? `, ${totals.voided} voided and not counted` : ""}
              {filtered ? ", filtered" : ""}
            </span>
            <dl className="m-0 flex flex-wrap gap-x-6 gap-y-1">
              <div className="flex items-baseline gap-2">
                <dt className="bb-muted type-meta">Income</dt>
                <dd className="bb-mono m-0 tabular-nums text-success">{formatTaka(totals.incomePoisha)}</dd>
              </div>
              <div className="flex items-baseline gap-2">
                <dt className="bb-muted type-meta">Expense</dt>
                <dd className="bb-mono m-0 tabular-nums text-text">{formatTaka(totals.expensePoisha)}</dd>
              </div>
              <div className="flex items-baseline gap-2">
                <dt className="bb-muted type-meta">Net</dt>
                <dd className={`bb-mono m-0 font-semibold tabular-nums ${totals.netPoisha < 0 ? "text-danger" : "text-text"}`}>{formatTaka(totals.netPoisha, { signed: true })}</dd>
              </div>
            </dl>
          </div>
        </section>
      </div>

      <TransactionModal
        open={adding || editing !== null}
        onClose={() => {
          setAdding(false);
          setEditing(null);
        }}
        fund={fund}
        closedMonths={closedMonths}
        projects={projectList}
        editing={editing}
        onSaved={(t, mode) => {
          setAdding(false);
          setEditing(null);
          toast({ tone: "success", title: mode === "added" ? `${t.direction === "income" ? "Income" : "Expense"} added` : "Transaction updated", description: `${t.description}, ${formatTaka(t.amountPoisha)}` });
          reload();
        }}
      />
      <VoidModal
        transaction={voiding}
        onClose={() => setVoiding(null)}
        onVoided={(t) => {
          setVoiding(null);
          toast({ tone: "success", icon: Trash2, title: "Transaction voided", description: `${t.description} no longer counts.` });
          reload();
        }}
      />
    </>
  );
}
