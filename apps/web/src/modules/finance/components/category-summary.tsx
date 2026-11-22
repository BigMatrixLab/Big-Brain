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
      <h2 id="category-heading" className="bb-section m-0">
        Spending by category
      </h2>
      <Table
        caption={`Spending by category for ${fund.name}`}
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
            <div className="flex items-center justify-between gap-3 type-ui">
              <span className="bb-muted">Total</span>
              <span className="bb-mono font-semibold">{formatTaka(spentPoisha)}</span>
            </div>
          ) : undefined
        }
      />
    </section>
  );
}
