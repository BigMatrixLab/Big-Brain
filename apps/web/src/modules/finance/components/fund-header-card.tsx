"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { FileText, Landmark } from "lucide-react";
import type { Fund, FundSheetSummary } from "@big-brain/types";
import { dhakaDayKey, formatBasisPoints, formatDayKey } from "@big-brain/shared";
import { SegmentBar, formatTakaExact } from "@big-brain/ui";
import { routes } from "@/shared/nav/routes";
import { fundPace, piText } from "../lib/fund-view";
import { FundStatusTag, FundTags } from "./fund-badges";

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid grid-cols-[minmax(8rem,40%)_1fr] items-baseline gap-x-4 gap-y-1 py-2 max-sm:grid-cols-1">
      <dt className="bb-muted type-meta m-0">{label}</dt>
      <dd className="m-0 min-w-0 break-words text-text">{children}</dd>
    </div>
  );
}

function Money({ label, poisha, tone, note }: { label: string; poisha: number; tone?: "danger"; note?: string }) {
  return (
    <div className="grid grid-cols-[1fr_auto] items-baseline gap-x-4 py-2">
      <dt className="bb-muted type-meta m-0">{label}</dt>
      <dd className={`bb-mono m-0 text-right tabular-nums ${tone === "danger" ? "text-danger" : "text-text"}`}>
        {formatTakaExact(poisha)}
        {note ? <span className="bb-muted type-meta block font-sans">{note}</span> : null}
      </dd>
    </div>
  );
}

/** The sheet's header: project details on the left, the computed block on the right. */
export function FundHeaderCard({ fund, summary }: { fund: Fund; summary: FundSheetSummary }) {
  const grant = fund.tags.includes("lab_grant");
  const pi = piText(fund);
  const pace = fundPace(fund, dhakaDayKey(Date.now()));
  return (
    <section className="bb-panel bb-cut grid grid-cols-1 gap-0 lg:grid-cols-[3fr_2fr]" aria-label="Fund details">
      <div className="flex min-w-0 flex-col gap-2 p-4">
        <span className="flex flex-wrap items-center gap-2">
          <span className="bb-icon-tile bb-icon-tile--sm" aria-hidden>
            <FileText className="bb-ico" aria-hidden />
          </span>
          <h2 className="bb-label m-0">Project details</h2>
          <FundTags tags={fund.tags} />
        </span>
        <dl className="m-0 divide-y divide-separator">
          <Row label="Project title">
            {fund.project ? (
              <Link className="bb-link" href={routes.project(fund.project.id)}>
                {fund.name}
              </Link>
            ) : (
              fund.name
            )}
          </Row>
          {grant || pi ? <Row label="Principal investigator (PI)">{pi ?? <span className="bb-muted">Not set</span>}</Row> : null}
          {grant || fund.ras.length ? (
            <Row label="Assigned RAs">{fund.ras.length ? fund.ras.map((r) => r.name).join(", ") : <span className="bb-muted">None assigned</span>}</Row>
          ) : null}
          <Row label="Project duration">
            {formatDayKey(fund.startsOn)} to {formatDayKey(fund.endsOn)}
          </Row>
          {grant || fund.awardId ? <Row label="Grant award ID">{fund.awardId ? <span className="bb-mono">{fund.awardId}</span> : <span className="bb-muted">Not set</span>}</Row> : null}
          <Row label="Funder or source">{fund.source}</Row>
          <Row label="Fund code">{fund.code ? <span className="bb-mono">{fund.code}</span> : <span className="bb-muted">Not set. Edit the fund to number its expenses.</span>}</Row>
        </dl>
      </div>
      <div className="flex min-w-0 flex-col gap-2 border-separator p-4 max-lg:border-t lg:border-l">
        <span className="flex items-center gap-2">
          <span className="bb-icon-tile bb-icon-tile--sm" aria-hidden>
            <Landmark className="bb-ico" aria-hidden />
          </span>
          <h2 className="bb-label m-0">Budget</h2>
        </span>
        <dl className="m-0 divide-y divide-separator">
          <Money label="Total award amount" poisha={summary.awardPoisha} />
          <Money label="Total spent" poisha={summary.spentPoisha} note="Approved expenses" />
          <Money label="Remaining balance" poisha={summary.remainingPoisha} tone={summary.remainingPoisha < 0 ? "danger" : undefined} />
          <div className="grid grid-cols-[1fr_auto] items-baseline gap-x-4 py-2">
            <dt className="bb-muted type-meta m-0">Budget utilisation</dt>
            <dd className={`bb-mono m-0 tabular-nums ${summary.utilisationBasisPoints > 10_000 ? "text-danger" : "text-text"}`}>{formatBasisPoints(summary.utilisationBasisPoints)}</dd>
          </div>
          <div className="grid grid-cols-[1fr_auto] items-center gap-x-4 py-2">
            <dt className="bb-muted type-meta m-0">Project status</dt>
            <dd className="m-0">
              <FundStatusTag status={fund.effectiveStatus} />
            </dd>
          </div>
        </dl>
        {/* Standard: the award as one meter, its pace line at the share of the duration gone (D2.7). FUI keeps the figures only. */}
        {summary.awardPoisha > 0 ? (
          <SegmentBar className="fui:hidden" label="Award spent" used={summary.spentPoisha} total={summary.awardPoisha} money pace={pace ?? undefined} />
        ) : null}
        {summary.pendingPoisha || summary.plannedPoisha ? (
          <p className="bb-muted type-meta m-0">
            Not counted yet: {formatTakaExact(summary.pendingPoisha)} pending and {formatTakaExact(summary.plannedPoisha)} planned.
          </p>
        ) : null}
      </div>
    </section>
  );
}
