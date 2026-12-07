"use client";

import { useRouter } from "next/navigation";
import { CircleCheck, Landmark, Lock } from "lucide-react";
import type { Fund } from "@big-brain/types";
import { formatDayKey, formatTaka } from "@big-brain/shared";
import { EmptyState, RollingNumber, StatusTag, Table, type TableColumn } from "@big-brain/ui";
import { routes } from "@/shared/nav/routes";
import { sharePct, toReceive } from "../lib/fund-view";

/**
 * The finance sheet's "Master funding portfolio": one row per fund with project, PI, RAs,
 * duration, award, spent, remaining, share burned and status. A row opens the fund sheet.
 */
export function PortfolioTable({ funds }: { funds: Fund[] | null }) {
  const router = useRouter();
  const rows = funds ?? [];
  const award = rows.reduce((n, f) => n + f.totalPoisha, 0);
  const spent = rows.reduce((n, f) => n + f.spentPoisha, 0);

  const columns: TableColumn<Fund>[] = [
    {
      id: "name",
      header: "Project name",
      sortValue: (f) => f.name.toLowerCase(),
      firstSortDirection: "ascending",
      cell: (f) => (
        <span className="flex min-w-[12rem] flex-col">
          <span className="text-text">{f.name}</span>
          <span className="bb-muted type-meta">{[f.code, f.project?.name, f.entityId === "lab" ? "Lab" : "Company"].filter(Boolean).join(" · ")}</span>
        </span>
      ),
    },
    { id: "pi", header: "PI", sortValue: (f) => f.pi?.name ?? f.piName ?? "", cell: (f) => f.pi?.name ?? f.piName ?? <span className="bb-muted">Not set</span> },
    { id: "ras", header: "Assigned RAs", cell: (f) => (f.assistants.length ? f.assistants.map((p) => p.name).join(", ") : <span className="bb-muted">None</span>) },
    {
      id: "duration",
      header: "Project duration",
      sortValue: (f) => f.startsOn,
      cell: (f) => (
        <span className="whitespace-nowrap">
          {formatDayKey(f.startsOn)}
          <span className="bb-muted"> to </span>
          {formatDayKey(f.endsOn)}
        </span>
      ),
    },
    { id: "award", header: "Total award", numeric: true, sortValue: (f) => f.totalPoisha, cell: (f) => formatTaka(f.totalPoisha) },
    { id: "received", header: "Received", numeric: true, sortValue: (f) => f.receivedPoisha, cell: (f) => <span className="text-success">{formatTaka(f.receivedPoisha)}</span> },
    {
      id: "toReceive",
      header: "To receive",
      numeric: true,
      sortValue: (f) => toReceive(f),
      cell: (f) => (toReceive(f) > 0 ? <span className="text-attention">{formatTaka(toReceive(f))}</span> : <span className="bb-muted">{formatTaka(0)}</span>),
    },
    { id: "spent", header: "Total spent", numeric: true, sortValue: (f) => f.spentPoisha, cell: (f) => formatTaka(f.spentPoisha) },
    {
      id: "left",
      header: "Remaining balance",
      numeric: true,
      sortValue: (f) => f.totalPoisha - f.spentPoisha,
      cell: (f) => <span className={f.totalPoisha - f.spentPoisha < 0 ? "font-semibold text-danger" : undefined}>{formatTaka(f.totalPoisha - f.spentPoisha)}</span>,
    },
    { id: "burn", header: "% burned", numeric: true, sortValue: (f) => (f.totalPoisha ? f.spentPoisha / f.totalPoisha : 0), cell: (f) => sharePct(f.spentPoisha, f.totalPoisha) },
    {
      id: "status",
      header: "Status",
      sortValue: (f) => f.status,
      cell: (f) =>
        f.status === "closed" ? (
          <StatusTag tone="neutral" icon={Lock}>
            Closed
          </StatusTag>
        ) : (
          <StatusTag tone="done" icon={CircleCheck}>
            Active
          </StatusTag>
        ),
    },
  ];

  return (
    <section aria-labelledby="portfolio-heading" className="flex min-w-0 flex-col gap-3">
      {/* Standard names it inside the card (title). */}
      <div className="bb-sectionhead flex flex-wrap items-center justify-between gap-2 standard:hidden">
        <h2 id="portfolio-heading" className="bb-section m-0">
          Master funding portfolio
        </h2>
        <span className="bb-sectionhead__rule" aria-hidden />
      </div>
      <Table
        caption="Master funding portfolio"
        title="Master funding portfolio"
        titleMeta={funds ? `${rows.length} ${rows.length === 1 ? "fund" : "funds"}` : undefined}
        columns={columns}
        rows={rows}
        getRowId={(f) => f.id}
        onRowClick={(f) => router.push(routes.fund(f.id))}
        status={funds ? "ready" : "loading"}
        loadingRows={4}
        empty={
          <EmptyState icon={Landmark} title="No funds yet" headingLevel={3}>
            Add a grant to start its expense register.
          </EmptyState>
        }
        footer={
          rows.length ? (
            <dl className="bb-tabletotals" aria-label="Total portfolio">
              <div>
                <dt>Total awards</dt>
                <dd><RollingNumber value={formatTaka(award)} id="portfolio:awards" /></dd>
              </div>
              <div>
                <dt>Received</dt>
                <dd><RollingNumber value={formatTaka(rows.reduce((n, f) => n + f.receivedPoisha, 0))} id="portfolio:received" /></dd>
              </div>
              <div>
                <dt>To receive</dt>
                <dd><RollingNumber value={formatTaka(rows.reduce((n, f) => n + Math.max(0, toReceive(f)), 0))} id="portfolio:toreceive" /></dd>
              </div>
              <div>
                <dt>Spent</dt>
                <dd><RollingNumber value={formatTaka(spent)} id="portfolio:spent" /></dd>
              </div>
              <div className="is-total">
                <dt>Remaining</dt>
                <dd><RollingNumber value={formatTaka(award - spent)} id="portfolio:remaining" /></dd>
              </div>
              <div>
                <dt>Portfolio burn rate</dt>
                <dd><RollingNumber value={sharePct(spent, award)} id="portfolio:burn" /></dd>
              </div>
            </dl>
          ) : undefined
        }
      />
    </section>
  );
}
