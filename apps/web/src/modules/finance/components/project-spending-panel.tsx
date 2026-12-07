"use client";

import { FolderKanban, ReceiptText } from "lucide-react";
import type { ExpenseCategory, FinanceOverview, ProjectSpending } from "@big-brain/types";
import { EXPENSE_CATEGORIES, EXPENSE_CATEGORY_LABEL, formatTaka } from "@big-brain/shared";
import { EmptyState, RollingNumber, Table, type TableColumn } from "@big-brain/ui";

/** Share of `part` in `whole`, one decimal, as the finance sheet shows it: "12.5%". */
function share(part: number, whole: number): string {
  return whole > 0 ? `${((part * 100) / whole).toFixed(1)}%` : "0.0%";
}

function money(poisha: number) {
  return poisha === 0 ? <span className="bb-muted">{formatTaka(0)}</span> : formatTaka(poisha);
}

/**
 * Expenses by project and category, like the finance sheet's portfolio breakdown:
 * Data collection, Transportation, Equipment, Salary and Others, then the total and its share.
 * Budget heads map onto the categories (Travel is Transportation, Field work is Data collection).
 */
export function ProjectSpendingPanel({ data }: { data: FinanceOverview | null }) {
  const rows = data?.byProject ?? [];
  const grand = rows.reduce((n, r) => n + r.totalPoisha, 0);
  const byCategory = (c: ExpenseCategory) => rows.reduce((n, r) => n + r.byCategory[c], 0);

  const columns: TableColumn<ProjectSpending>[] = [
    {
      id: "project",
      header: "Project",
      sortValue: (r) => (r.project ? r.project.name.toLowerCase() : "￿"),
      firstSortDirection: "ascending",
      cell: (r) => (
        <span className="flex items-center gap-2 whitespace-nowrap">
          <FolderKanban className="bb-ico text-text-muted" aria-hidden />
          {r.project ? r.project.name : <span className="bb-muted">No project</span>}
        </span>
      ),
    },
    ...EXPENSE_CATEGORIES.map(
      (c): TableColumn<ProjectSpending> => ({ id: c, header: EXPENSE_CATEGORY_LABEL[c], numeric: true, sortValue: (r) => r.byCategory[c], cell: (r) => money(r.byCategory[c]) }),
    ),
    { id: "total", header: "Total", numeric: true, sortValue: (r) => r.totalPoisha, cell: (r) => <span className="font-semibold text-text">{formatTaka(r.totalPoisha)}</span> },
    { id: "share", header: "% of total", numeric: true, sortValue: (r) => r.totalPoisha, cell: (r) => share(r.totalPoisha, grand) },
  ];

  return (
    <section aria-labelledby="by-project-heading" className="flex min-w-0 flex-col gap-3">
      {/* Standard names it inside the card (title). */}
      <div className="bb-sectionhead flex flex-wrap items-center justify-between gap-2 standard:hidden">
        <h2 id="by-project-heading" className="bb-section m-0">
          Spending by project
        </h2>
        <span className="bb-sectionhead__rule" aria-hidden />
      </div>
      <Table
        caption="Expenses by project and category, all time"
        title="Spending by project"
        titleMeta={data ? `${rows.length} ${rows.length === 1 ? "project" : "projects"}` : undefined}
        columns={columns}
        rows={rows}
        getRowId={(r) => r.project?.id ?? "none"}
        status={data ? "ready" : "loading"}
        loadingRows={4}
        empty={
          <EmptyState icon={ReceiptText} title="No expenses yet" headingLevel={3}>
            Expenses recorded in the funds appear here by project and category.
          </EmptyState>
        }
        footer={
          rows.length > 0 ? (
            <dl className="bb-tabletotals" aria-label="Totals by category">
              {EXPENSE_CATEGORIES.map((c) => (
                <div key={c}>
                  <dt>{EXPENSE_CATEGORY_LABEL[c]}</dt>
                  <dd>
                    <RollingNumber value={formatTaka(byCategory(c))} id={`spending:${c}`} /> <small>{share(byCategory(c), grand)}</small>
                  </dd>
                </div>
              ))}
              <div className="is-total">
                <dt>Total</dt>
                <dd><RollingNumber value={formatTaka(grand)} id="spending:total" /></dd>
              </div>
            </dl>
          ) : undefined
        }
      />
    </section>
  );
}
