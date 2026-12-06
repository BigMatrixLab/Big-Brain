"use client";

import { PiggyBank } from "lucide-react";
import type { Fund } from "@big-brain/types";
import { formatTaka } from "@big-brain/shared";
import { EmptyState, Table, type TableColumn } from "@big-brain/ui";
import { categoryRows, type CategoryRow } from "../lib/fund-view";

/**
 * Spend by category with its share, the sheet's "Expense category / Total spent / % of total".
 * Choosing a row shows only that category in the register; choosing it again shows all.
 */
export function CategorySummary({ fund, activeCategory, onShow }: { fund: Fund; activeCategory: string; onShow: (category: string) => void }) {
  const { rows, spentPoisha } = categoryRows(fund);
  const columns: TableColumn<CategoryRow>[] = [
    {
      id: "category",
      header: "Category",
      cell: (r) => (
        <span className={activeCategory === r.category ? "font-semibold text-text" : "text-text"}>
          {r.label}
          {activeCategory === r.category ? <span className="bb-muted type-meta font-normal"> · shown below</span> : null}
        </span>
      ),
    },
    { id: "spent", header: "Total spent", numeric: true, cell: (r) => formatTaka(r.spentPoisha) },
    { id: "share", header: "% of total", numeric: true, cell: (r) => r.share },
  ];

  return (
    <section aria-labelledby="category-heading" className="flex min-w-0 flex-col gap-3">
      {/* FUI: the table's title bar names it, as on the Dashboard. */}
      {/* Standard names it inside the card (title). */}
      <h2 id="category-heading" className="bb-section m-0 standard:hidden fui:sr-only">
        Spending by category
      </h2>
      <Table
        // Short: the page title names the fund, and FUI builds the card code from the last word.
        caption="Spending by category"
        title="Spending by category"
        titleMeta={`${rows.length} ${rows.length === 1 ? "category" : "categories"}`}
        meta={`${rows.length} ${rows.length === 1 ? "category" : "categories"} · ${formatTaka(spentPoisha)} spent`}
        columns={columns}
        rows={rows}
        getRowId={(r) => r.category}
        compact
        onRowClick={(r) => onShow(activeCategory === r.category ? "all" : r.category)}
        empty={
          <EmptyState icon={PiggyBank} title="No categories yet">
            Edit the fund details to add categories.
          </EmptyState>
        }
        footer={
          rows.length ? (
            <>
              <div className="flex items-center justify-between gap-3 type-ui fui:hidden">
                <span className="bb-muted">Total</span>
                <span className="bb-mono font-semibold">{formatTaka(spentPoisha)}</span>
              </div>
              {/* FUI: the totals as tiles, like the Master funding portfolio. */}
              <dl className="bb-tabletotals hidden fui:flex" aria-label="Spending totals">
                <div className="is-total">
                  <dt>Total spent</dt>
                  <dd>{formatTaka(spentPoisha)}</dd>
                </div>
                <div>
                  <dt>Of the award</dt>
                  <dd>{fund.totalPoisha > 0 ? `${Math.round((spentPoisha * 100) / fund.totalPoisha)}%` : "-"}</dd>
                </div>
              </dl>
            </>
          ) : undefined
        }
      />
    </section>
  );
}
