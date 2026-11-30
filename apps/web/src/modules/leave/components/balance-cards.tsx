"use client";

import { CalendarCheck, Info } from "lucide-react";
import type { LeaveBalance } from "@big-brain/types";
import { LoadingRegion, StatCard } from "@big-brain/ui";
import { leftLabel, usedLabel, usedPercent } from "../lib/leave-view";
import { LeaveError, type Loaded } from "./leave-parts";

/** One card per leave type: days left, then used and pending. Unpaid shows "No limit". */
export function BalanceCards({ balances, onRetry, year }: { balances: Loaded<LeaveBalance[]>; onRetry: () => void; year?: number }) {
  if (balances.status === "error") return <LeaveError title="Could not load your balances" message={balances.error.message} onRetry={onRetry} />;
  if (balances.status === "loading") {
    return (
      <LoadingRegion label="Loading your balances" className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        {[0, 1, 2, 3].map((i) => (
          <StatCard key={i} loading label="" value="" />
        ))}
      </LoadingRegion>
    );
  }
  return (
    <section aria-label={year ? `Leave balances for ${year}` : "Leave balances"} className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
      {balances.data.map((b) => (
        <StatCard
          key={b.type.id}
          label={`${b.type.name} leave left`}
          value={leftLabel(b)}
          icon={b.yearlyHalfDays === null ? Info : CalendarCheck}
          progress={usedPercent(b)}
          footer={<span className="bb-muted type-meta">{usedLabel(b)}</span>}
        />
      ))}
    </section>
  );
}
