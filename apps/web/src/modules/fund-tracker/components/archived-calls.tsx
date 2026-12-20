"use client";

import { useState } from "react";
import { Archive, RotateCcw, SearchX } from "lucide-react";
import type { FundOpportunity } from "@big-brain/types";
import { formatDateTime, formatMoney, formatRelative, FUND_OPPORTUNITY_TYPE_LABEL, FUND_STAGE_LABEL, FUND_STAGES } from "@big-brain/shared";
import { Button, EmptyState, StatusTag, Table, type TableColumn } from "@big-brain/ui";
import { PageError } from "@/shell/states";
import type { ResourceResult } from "@/shared/data/use-resource";
import { STAGE_ICON, STAGE_TONE } from "./tracker-views";

export interface ArchivedCallsProps {
  /** The archived calls, from `api.fundTracker.list({ archived: true })`. */
  calls: ResourceResult<FundOpportunity[]>;
  /** The page's filters applied to the archived calls. */
  filter: (calls: readonly FundOpportunity[]) => FundOpportunity[];
  filtering: boolean;
  /** Puts the call back on the board, in the stage it was in; resolves once it is back. */
  onRestore: (call: FundOpportunity) => Promise<void>;
}

/** Archived funding calls, newest archived first, each with Restore. Nothing is deleted; history keeps the archiving. */
export function ArchivedCalls({ calls, filter, filtering, onRestore }: ArchivedCallsProps) {
  const [restoring, setRestoring] = useState<string | null>(null);
  const all = calls.status === "ready" ? calls.data : [];
  const rows = filter(all);

  const restore = async (call: FundOpportunity) => {
    setRestoring(call.id);
    try {
      await onRestore(call);
    } finally {
      setRestoring(null);
    }
  };

  const columns: TableColumn<FundOpportunity>[] = [
    {
      id: "call",
      header: "Call",
      sortValue: (c) => c.title.toLowerCase(),
      cell: (c) => (
        <span className="flex min-w-[14rem] flex-col gap-0.5">
          <span className="text-text">{c.title}</span>
          <span className="bb-muted type-meta">{c.funder}</span>
        </span>
      ),
    },
    {
      id: "type",
      header: "Type and entity",
      cell: (c) => (
        <span className="flex flex-col whitespace-nowrap">
          <span>{FUND_OPPORTUNITY_TYPE_LABEL[c.type]}</span>
          <span className="bb-muted type-meta">{c.entityId === "lab" ? "Lab" : "Company"}</span>
        </span>
      ),
    },
    {
      id: "stage",
      header: "Stage",
      sortValue: (c) => FUND_STAGES.indexOf(c.stage),
      cell: (c) => (
        <StatusTag tone={STAGE_TONE[c.stage]} icon={STAGE_ICON[c.stage]}>
          {FUND_STAGE_LABEL[c.stage]}
        </StatusTag>
      ),
    },
    { id: "amount", header: "Expected", numeric: true, cell: (c) => formatMoney(c.amountPoisha, c.currency) },
    {
      id: "archived",
      header: "Archived",
      sortValue: (c) => c.archivedAt ?? "",
      firstSortDirection: "descending",
      cell: (c) =>
        c.archivedAt ? (
          <time dateTime={c.archivedAt} title={formatDateTime(c.archivedAt)} className="whitespace-nowrap">
            {formatRelative(c.archivedAt)}
          </time>
        ) : null,
    },
    {
      id: "restore",
      header: "Restore",
      hideHeader: true,
      width: "120px",
      cell: (c) => (
        <span className="flex justify-end">
          <Button size="sm" variant="secondary" icon={RotateCcw} busy={restoring === c.id} busyLabel="Restoring..." aria-label={`Restore ${c.title}`} onClick={() => void restore(c)}>
            Restore
          </Button>
        </span>
      ),
    },
  ];

  if (calls.status === "error") return <PageError error={calls.error} onRetry={calls.reload} title="Could not load the archived calls" />;

  return (
    <Table
      caption="Archived funding calls"
      title="Archived calls"
      titleMeta={calls.status === "ready" ? (filtering ? `${rows.length} of ${all.length} match the filters` : `${all.length} ${all.length === 1 ? "call" : "calls"}`) : undefined}
      meta={calls.status === "ready" ? `${rows.length} ${rows.length === 1 ? "call" : "calls"} · newest archived first` : undefined}
      columns={columns}
      rows={rows}
      getRowId={(c) => c.id}
      defaultSort={{ columnId: "archived", direction: "descending" }}
      status={calls.status === "loading" ? "loading" : "ready"}
      empty={
        filtering && all.length > 0 ? (
          <EmptyState icon={SearchX} title="No archived calls match these filters">
            Clear the filters to see every archived call.
          </EmptyState>
        ) : (
          <EmptyState icon={Archive} title="No archived calls">
            Archived calls show here, newest first, so they can be restored. Nothing is ever deleted.
          </EmptyState>
        )
      }
    />
  );
}
