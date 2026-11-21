"use client";

import { useEffect, useMemo, useRef } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { ArrowLeft, Info, Printer } from "lucide-react";
import type { EntityId } from "@big-brain/types";
import { dhakaDayKey } from "@big-brain/shared";
import { Button, LoadingRegion, Skeleton } from "@big-brain/ui";
import { ApiError } from "@big-brain/api-client";
import { MockPanel } from "@/dev/mock-panel";
import { api } from "@/shared/api/client";
import { useResource } from "@/shared/data/use-resource";
import { routes } from "@/shared/nav/routes";
import { PageError } from "@/shell/states";
import { FundReportView, OverviewReportView } from "../components/finance-report";
import { fundReport, overviewReport, type FundReport, type OverviewReport } from "../lib/print-view";
import { parseStatusFilter, parseTagFilter } from "../lib/portfolio-view";

type Loaded = { kind: "fund"; report: FundReport } | { kind: "overview"; report: OverviewReport };

const parseEntity = (value: string | null): "all" | EntityId => (value === "lab" || value === "solutions" ? value : "all");

/**
 * Print view for funder reports (finance-v2-plan.md, phase 5): the fund sheet or the overview on
 * letterhead, outside the app shell, flowing over A4 pages. "Download PDF" opens it with `print=1`,
 * which opens the browser's print dialog once the data and fonts are ready (decision 0005).
 * The export itself is recorded in the audit log by the Export menu before this opens.
 */
export default function FinancePrintPage() {
  const params = useSearchParams();
  const kind = params.get("kind") === "overview" ? "overview" : "fund";
  const id = params.get("id") ?? "";
  const entity = parseEntity(params.get("entity"));
  const tag = parseTagFilter(params.get("tag"));
  const status = parseStatusFilter(params.get("status"));
  const autoPrint = params.get("print") === "1";
  const today = useMemo(() => dhakaDayKey(Date.now()), []);
  const loaded = useResource<Loaded>(async () => {
    if (kind === "overview") return { kind, report: overviewReport(await api.finance.overview({ entity, tag, status }), today) };
    if (!id) throw new ApiError("not_found", "No fund was named in the link. Open a fund from Finance.", 404);
    return { kind, report: fundReport(await api.finance.fund(id), today) };
  }, [kind, id, entity, tag, status, today]);
  const printed = useRef(false);

  useEffect(() => {
    // The browser offers the title as the PDF's file name.
    if (loaded.status === "ready") document.title = loaded.data.report.fileName.replace(/\.pdf$/, "");
  }, [loaded.status, loaded.data]);

  useEffect(() => {
    if (!autoPrint || loaded.status !== "ready" || printed.current) return;
    printed.current = true;
    let cancelled = false;
    void document.fonts.ready.then(() => {
      if (!cancelled) window.setTimeout(() => window.print(), 150);
    });
    return () => {
      cancelled = true;
    };
  }, [autoPrint, loaded.status]);

  const back = kind === "fund" && id ? { href: routes.fund(id), label: "Fund sheet" } : { href: routes.finance, label: "Finance" };
  const heading = loaded.status === "ready" ? loaded.data.report.title : kind === "fund" ? "Fund sheet" : "Finance portfolio";

  return (
    <div className="min-h-dvh bg-bg text-text print:min-h-0 print:bg-transparent">
      <div className="sticky top-0 z-10 border-b border-separator bg-surface print:hidden">
        <div className="mx-auto flex max-w-[1180px] flex-wrap items-center gap-3 px-4 py-3">
          <Link href={back.href} className="bb-btn bb-btn--ghost bb-btn--sm">
            <ArrowLeft className="bb-ico" aria-hidden />
            {back.label}
          </Link>
          <h1 className="bb-section m-0 min-w-0 flex-1 truncate">{heading}</h1>
          {loaded.status === "ready" ? (
            <Button variant="solid" icon={Printer} onClick={() => window.print()}>
              Print or save as PDF
            </Button>
          ) : null}
        </div>
        {loaded.status === "ready" ? (
          <p className="bb-muted mx-auto m-0 flex max-w-[1180px] items-start gap-1.5 px-4 pb-3 type-meta">
            <Info className="bb-ico mt-0.5 flex-none" aria-hidden />
            To save a PDF, choose Save as PDF as the destination in the print dialog. Set margins to Default and turn headers and footers off.
          </p>
        ) : null}
      </div>

      <main className="mx-auto flex max-w-[1180px] flex-col gap-4 px-4 py-6 print:m-0 print:block print:max-w-none print:p-0">
        {loaded.status === "loading" && (
          <LoadingRegion label="Loading the report" className="mx-auto w-full max-w-[794px]">
            <Skeleton shape="block" height={600} />
          </LoadingRegion>
        )}
        {loaded.status === "error" && <PageError error={loaded.error} onRetry={loaded.reload} title="Could not open this report" />}
        {loaded.status === "ready" && (
          <div className="overflow-x-auto print:overflow-visible">
            <div className="mx-auto w-fit shadow-card print:shadow-none">
              {loaded.data.kind === "fund" ? <FundReportView report={loaded.data.report} /> : <OverviewReportView report={loaded.data.report} />}
            </div>
          </div>
        )}
      </main>
      <div className="print:hidden">
        <MockPanel />
      </div>
    </div>
  );
}
