"use client";

import type { ReactNode } from "react";
import type { PortfolioCategoryBreakdown } from "@big-brain/types";
import { formatBasisPoints } from "@big-brain/shared";
import { Table, formatTakaExact, type TableColumn } from "@big-brain/ui";

const TOTAL = "__total";

interface Row {
  id: string;
  name: string;
  byFund: number[];
  totalPoisha: number;
  shareBasisPoints: number;
}

function Amount({ poisha, bold }: { poisha: number; bold: boolean }) {
  if (poisha === 0 && !bold) return <span className="bb-muted">{formatTakaExact(0)}</span>;
  return bold ? <b>{formatTakaExact(poisha)}</b> : <>{formatTakaExact(poisha)}</>;
}

/** Portfolio expense breakdown by category: categories as rows, one column per fund, total and share. */
export function CategoryBreakdown({ data, loading, empty }: { data: PortfolioCategoryBreakdown | null; loading: boolean; empty: ReactNode }) {
  const funds = data?.funds ?? [];
  const rows: Row[] = data
    ? [
        ...data.rows.map((r) => ({ id: r.name, ...r })),
        { id: TOTAL, name: "Total", byFund: data.totalsByFund, totalPoisha: data.totalPoisha, shareBasisPoints: data.totalPoisha ? 10_000 : 0 },
      ]
    : [];
  const bold = (r: Row) => r.id === TOTAL;
  const columns: TableColumn<Row>[] = [
    { id: "name", header: "Expense category", cell: (r) => (bold(r) ? <b>Total</b> : <span className="whitespace-nowrap">{r.name}</span>) },
    ...funds.map(
      (f, i): TableColumn<Row> => ({
        id: `fund-${f.id}`,
        header: (
          <span className="inline-block min-w-[7rem] whitespace-normal" title={f.name}>
            {f.code ?? f.name}
          </span>
        ),
        numeric: true,
        cell: (r) => <Amount poisha={r.byFund[i] ?? 0} bold={bold(r)} />,
      }),
    ),
    { id: "total", header: "Total portfolio", numeric: true, cell: (r) => <Amount poisha={r.totalPoisha} bold /> },
    { id: "share", header: "% of total expenses", numeric: true, cell: (r) => (bold(r) ? <b>{formatBasisPoints(r.shareBasisPoints)}</b> : formatBasisPoints(r.shareBasisPoints)) },
  ];
  return (
    <div className="flex flex-col gap-2">
      <Table
        caption="Portfolio expense breakdown by category"
        columns={columns}
        rows={funds.length ? rows : []}
        getRowId={(r) => r.id}
        compact
        status={loading ? "loading" : "ready"}
        loadingRows={5}
        empty={empty}
      />
      {funds.length ? (
        <p className="bb-muted type-meta m-0">
          Columns by fund code:{" "}
          {funds.map((f, i) => (
            <span key={f.id}>
              {i ? ", " : null}
              <span className="bb-mono">{f.code ?? "No code"}</span> {f.name}
            </span>
          ))}
          . Approved expenses only.
        </p>
      ) : null}
    </div>
  );
}
