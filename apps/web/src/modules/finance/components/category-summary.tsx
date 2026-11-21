"use client";

import { useState } from "react";
import { ListFilter, Pencil, PiggyBank, Plus, Trash2 } from "lucide-react";
import type { Fund, FundCategorySummary, FundSheetSummary } from "@big-brain/types";
import { formatBasisPoints } from "@big-brain/shared";
import { Button, EmptyState, IconButton, Table, formatTakaExact, useToast, type TableColumn } from "@big-brain/ui";
import { api } from "@/shared/api/client";
import { remainingText } from "../lib/finance-view";
import { CategoryModal } from "./category-modal";

type Row = FundCategorySummary | { id: "__total"; name: string; spentPoisha: number; shareBasisPoints: number; allocatedPoisha: null; removed: false };

const TOTAL = "__total";

export interface CategorySummaryProps {
  fund: Fund;
  summary: FundSheetSummary;
  /** The category the register is filtered to, or "all". */
  activeHeadId: string;
  onShowEntries: (headId: string) => void;
  onChanged: () => void;
}

/** "Expense category / Total spent / % of total" with a total row, as on the grant sheet. */
export function CategorySummary({ fund, summary, activeHeadId, onShowEntries, onChanged }: CategorySummaryProps) {
  const { toast } = useToast();
  const [editing, setEditing] = useState<FundCategorySummary | null>(null);
  const [adding, setAdding] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);

  const remove = async (row: FundCategorySummary) => {
    setBusyId(row.id);
    try {
      await api.finance.removeCategory(fund.id, row.id);
      toast({ tone: "success", icon: Trash2, title: `${row.name} removed`, description: "Expenses filed under it keep it. New expenses cannot pick it." });
      onChanged();
    } catch (error) {
      toast({ tone: "danger", title: "Could not remove the category", description: error instanceof Error ? error.message : "Try again in a moment." });
    } finally {
      setBusyId(null);
    }
  };

  const rows: Row[] = [...summary.categories, { id: TOTAL, name: "Total", spentPoisha: summary.spentPoisha, shareBasisPoints: summary.spentPoisha ? 10_000 : 0, allocatedPoisha: null, removed: false }];
  const head = (id: string) => fund.heads.find((h) => h.id === id);
  const columns: TableColumn<Row>[] = [
    {
      id: "name",
      header: "Expense category",
      cell: (r) =>
        r.id === TOTAL ? (
          <b>Total</b>
        ) : (
          <span className="flex flex-col gap-0.5">
            <span>
              {r.name}
              {r.removed ? <span className="bb-muted"> (removed)</span> : null}
            </span>
            {r.allocatedPoisha !== null && head(r.id) ? <span className={`type-meta ${(head(r.id)?.remainingPoisha ?? 0) < 0 ? "text-danger" : "bb-muted"}`}>{remainingText(head(r.id)!)} of {formatTakaExact(r.allocatedPoisha)}</span> : null}
          </span>
        ),
    },
    { id: "spent", header: "Total spent", numeric: true, cell: (r) => (r.id === TOTAL ? <b>{formatTakaExact(r.spentPoisha)}</b> : formatTakaExact(r.spentPoisha)) },
    { id: "share", header: "% of total", numeric: true, cell: (r) => (r.id === TOTAL ? <b>{formatBasisPoints(r.shareBasisPoints)}</b> : formatBasisPoints(r.shareBasisPoints)) },
  ];

  return (
    <section aria-labelledby="categories-heading" className="flex flex-col gap-3">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <h2 id="categories-heading" className="bb-section m-0">
          Category summary
        </h2>
        <Button variant="secondary" size="sm" icon={Plus} onClick={() => setAdding(true)}>
          Add category
        </Button>
      </div>
      <Table
        caption={`Spending by category in ${fund.name}`}
        columns={columns}
        rows={summary.categories.length ? rows : []}
        getRowId={(r) => r.id}
        compact
        rowActions={(r) =>
          r.id === TOTAL || r.removed ? null : (
            <span className="inline-flex gap-1">
              <IconButton
                label={activeHeadId === r.id ? `Show every category in the register` : `Show ${r.name} entries in the register`}
                tooltip={activeHeadId === r.id ? "Show all entries" : "Show entries"}
                icon={ListFilter}
                size="sm"
                aria-pressed={activeHeadId === r.id}
                onClick={() => onShowEntries(activeHeadId === r.id ? "all" : r.id)}
              />
              <IconButton label={`Edit ${r.name}`} tooltip="Edit" icon={Pencil} size="sm" onClick={() => setEditing(r as FundCategorySummary)} />
              <IconButton label={`Remove ${r.name}`} tooltip="Remove" icon={Trash2} size="sm" disabled={busyId === r.id} onClick={() => void remove(r as FundCategorySummary)} />
            </span>
          )
        }
        empty={
          <EmptyState
            icon={PiggyBank}
            title="No categories yet"
            action={
              <Button icon={Plus} onClick={() => setAdding(true)}>
                Add category
              </Button>
            }
          >
            Add categories such as RA salary, equipment and transportation to file expenses under.
          </EmptyState>
        }
      />
      <CategoryModal
        open={adding || editing !== null}
        fundId={fund.id}
        editing={editing}
        onClose={() => {
          setAdding(false);
          setEditing(null);
        }}
        onSaved={(name, mode) => {
          setAdding(false);
          setEditing(null);
          toast({ tone: "success", title: mode === "added" ? `${name} added` : `${name} saved` });
          onChanged();
        }}
      />
    </section>
  );
}
