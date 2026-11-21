"use client";

import { useState, type ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { PortfolioRow, PortfolioTotals } from "@big-brain/types";
import { formatBasisPoints, formatDayKey } from "@big-brain/shared";
import { Table, formatTakaExact, type SortState, type TableColumn } from "@big-brain/ui";
import { routes } from "@/shared/nav/routes";
import { PORTFOLIO_SORT, burnTone, rowPiText, rowRasText, sortPortfolio } from "../lib/portfolio-view";
import { FundStatusTag, FundTags } from "./fund-badges";

const TOTAL = "__total";

type Row = PortfolioRow | ({ fundId: typeof TOTAL } & PortfolioTotals);

const isTotal = (r: Row): r is { fundId: typeof TOTAL } & PortfolioTotals => r.fundId === TOTAL;

function Muted({ children }: { children: string }) {
  return <span className="bb-muted">{children}</span>;
}

function Money({ poisha, bold, danger }: { poisha: number; bold?: boolean; danger?: boolean }) {
  const text = formatTakaExact(poisha);
  return <span className={danger ? "text-danger" : undefined}>{bold ? <b>{text}</b> : text}</span>;
}

function Burned({ bp, bold }: { bp: number; bold?: boolean }) {
  const tone = burnTone(bp);
  const text = formatBasisPoints(bp);
  return <span className={tone === "danger" ? "text-danger" : tone === "attention" ? "text-attention" : undefined}>{bold ? <b>{text}</b> : text}</span>;
}

/** A header on two lines, so the table fits a 1440 window without abbreviating. */
function TwoLines({ first, second }: { first: string; second: string }) {
  return (
    <>
      {first}
      <br />
      {second}
    </>
  );
}

/** PI and RA names wrap onto a second line instead of widening the column. */
function Wrap({ children }: { children: ReactNode }) {
  return <span className="block min-w-[6rem] max-w-[8.5rem] whitespace-normal">{children}</span>;
}

/** Master funding portfolio: one row per fund, sortable by any column, with a pinned total row. */
export function PortfolioTable({ rows, total, loading, empty }: { rows: readonly PortfolioRow[]; total: PortfolioTotals | null; loading: boolean; empty: ReactNode }) {
  const router = useRouter();
  const [sort, setSort] = useState<SortState | null>(null);
  const sorted: Row[] = sortPortfolio(rows, sort);
  const shown: Row[] = rows.length && total ? [...sorted, { fundId: TOTAL, ...total }] : [];
  const sortBy = (id: string) => (r: Row) => (isTotal(r) ? null : PORTFOLIO_SORT[id]!(r));

  const columns: TableColumn<Row>[] = [
    {
      id: "name",
      header: "Project name",
      sortValue: sortBy("name"),
      cell: (r) =>
        isTotal(r) ? (
          <b>Total portfolio</b>
        ) : (
          <span className="flex min-w-[9.5rem] flex-col gap-1">
            <Link className="bb-link" href={routes.fund(r.fundId)}>
              {r.name}
            </Link>
            <span className="flex flex-wrap items-center gap-1.5">
              {r.code ? <span className="bb-mono bb-muted type-meta">{r.code}</span> : null}
              <FundTags tags={r.tags} />
            </span>
          </span>
        ),
    },
    { id: "pi", header: <TwoLines first="Principal" second="investigator (PI)" />, sortValue: sortBy("pi"), cell: (r) => (isTotal(r) ? null : <Wrap>{rowPiText(r) ?? <Muted>Not set</Muted>}</Wrap>) },
    { id: "ras", header: <TwoLines first="Assigned" second="RAs" />, sortValue: sortBy("ras"), cell: (r) => (isTotal(r) ? null : <Wrap>{rowRasText(r) ?? <Muted>None</Muted>}</Wrap>) },
    {
      id: "duration",
      header: <TwoLines first="Project" second="duration" />,
      sortValue: sortBy("duration"),
      cell: (r) =>
        isTotal(r) ? null : (
          <span className="whitespace-nowrap">
            {formatDayKey(r.startsOn)} to
            <br />
            {formatDayKey(r.endsOn)}
          </span>
        ),
    },
    { id: "award", header: <TwoLines first="Total" second="award" />, numeric: true, sortValue: sortBy("award"), cell: (r) => <Money poisha={r.awardPoisha} bold={isTotal(r)} /> },
    {
      id: "spent",
      header: <TwoLines first="Total" second="spent" />,
      numeric: true,
      sortValue: sortBy("spent"),
      cell: (r) => (
        <span className="flex flex-col items-end gap-0.5">
          <Money poisha={r.spentPoisha} bold={isTotal(r)} />
          {r.pendingPoisha ? <span className="bb-muted type-meta font-sans">{formatTakaExact(r.pendingPoisha)} pending</span> : null}
        </span>
      ),
    },
    { id: "remaining", header: <TwoLines first="Remaining" second="balance" />, numeric: true, sortValue: sortBy("remaining"), cell: (r) => <Money poisha={r.remainingPoisha} bold={isTotal(r)} danger={r.remainingPoisha < 0} /> },
    { id: "burned", header: "% burned", numeric: true, sortValue: sortBy("burned"), cell: (r) => <Burned bp={r.burnedBasisPoints} bold={isTotal(r)} /> },
    { id: "status", header: "Status", sortValue: sortBy("status"), cell: (r) => (isTotal(r) ? null : <FundStatusTag status={r.status} />) },
  ];

  return (
    <Table
      caption="Master funding portfolio"
      columns={columns}
      rows={shown}
      getRowId={(r) => r.fundId}
      sort={sort}
      onSortChange={setSort}
      clientSort={false}
      compact
      className="[&_td]:px-2.5! [&_th]:px-2.5!"
      status={loading ? "loading" : "ready"}
      loadingRows={4}
      onRowClick={(r) => {
        if (!isTotal(r)) router.push(routes.fund(r.fundId));
      }}
      empty={empty}
    />
  );
}
