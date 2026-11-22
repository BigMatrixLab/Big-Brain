"use client";

import { Banknote, Landmark, Pencil, ReceiptText, Wallet } from "lucide-react";
import type { Fund } from "@big-brain/types";
import { formatTaka } from "@big-brain/shared";
import { Button, StatCard, StatusTag } from "@big-brain/ui";
import { receivedShare, toReceive } from "../lib/fund-view";

/**
 * The grant's header, kept short: award, received (with what is still to come from the funder),
 * spent and remaining (with what is in hand now), then one line of PI, RAs, award id and code.
 */
export function FundDetailsCard({ fund, onEdit }: { fund: Fund; onEdit: () => void }) {
  const remaining = fund.totalPoisha - fund.spentPoisha;
  const due = toReceive(fund);
  const spentPct = fund.totalPoisha > 0 ? Math.round((fund.spentPoisha * 100) / fund.totalPoisha) : 0;
  const facts: { label: string; value: string | null }[] = [
    { label: "PI", value: fund.pi?.name ?? fund.piName },
    { label: "RAs", value: fund.assistants.length ? fund.assistants.map((p) => p.name).join(", ") : null },
    { label: "Award ID", value: fund.awardId },
    { label: "Code", value: fund.code },
  ];

  return (
    <section aria-label="Fund details" className="flex flex-col gap-3">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 sm:gap-4 xl:grid-cols-4">
        <StatCard label="Total award" icon={Landmark} value={formatTaka(fund.totalPoisha)} tabular footer={<span className="bb-muted">From {fund.source}</span>} />
        <StatCard
          label="Received"
          icon={Banknote}
          tone="success"
          value={formatTaka(fund.receivedPoisha)}
          tabular
          progress={Math.min(100, receivedShare(fund))}
          footer={
            due < 0 ? (
              <StatusTag tone="amber" icon={Banknote}>
                Received more than the award
              </StatusTag>
            ) : due === 0 ? (
              <span className="bb-muted">All of the award received</span>
            ) : (
              <span>
                <span className="bb-mono font-semibold text-attention">{formatTaka(due)}</span> still to receive
              </span>
            )
          }
        />
        <StatCard label="Total spent" icon={ReceiptText} tone="attention" value={formatTaka(fund.spentPoisha)} tabular footer={<span className="bb-muted">{spentPct}% of the award</span>} />
        <StatCard
          label="Remaining"
          icon={Wallet}
          tone={remaining < 0 ? "danger" : "accent"}
          value={formatTaka(remaining)}
          tabular
          footer={
            <span className={fund.balancePoisha < 0 ? "text-danger" : undefined}>
              <span className="bb-mono font-semibold">{formatTaka(fund.balancePoisha)}</span> in hand now
            </span>
          }
        />
      </div>
      <div className="bb-panel bb-cut flex flex-wrap items-center justify-between gap-x-6 gap-y-2 px-4 py-2">
        <dl className="m-0 flex flex-wrap gap-x-6 gap-y-1 type-ui">
          {facts.map((f) => (
            <div key={f.label} className="flex min-w-0 gap-1.5">
              <dt className="bb-muted">{f.label}</dt>
              <dd className={`m-0 min-w-0 break-words ${f.value ? "text-text" : "bb-muted"}`}>{f.value ?? "Not set"}</dd>
            </div>
          ))}
        </dl>
        <Button variant="ghost" size="sm" icon={Pencil} onClick={onEdit}>
          Edit details
        </Button>
      </div>
    </section>
  );
}
