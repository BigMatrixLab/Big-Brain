"use client";

import { CircleAlert, FlaskConical, Gauge, Landmark, PiggyBank, ReceiptText } from "lucide-react";
import type { PortfolioKeyFigures as KeyFigures } from "@big-brain/types";
import { formatBasisPoints } from "@big-brain/shared";
import { StatCard, formatTakaExact } from "@big-brain/ui";
import { routes } from "@/shared/nav/routes";
import { burnTone } from "../lib/portfolio-view";

const GRID = "grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3";

function Caption({ children }: { children: string }) {
  return <span className="bb-muted">{children}</span>;
}

/**
 * The Overview sheet's six key figures, each with its caption.
 * `monthlySpent` (oldest first) draws Standard's sparkline under Total expenses.
 */
export function PortfolioKeyFigures({ figures, monthlySpent }: { figures: KeyFigures | null; monthlySpent?: readonly number[] }) {
  if (!figures) {
    return (
      <div className={GRID}>
        {["Total grant awards", "Total expenses", "Remaining balance", "Portfolio burn rate", "Active projects", "Pending approvals"].map((label) => (
          <StatCard key={label} label={label} value="" loading />
        ))}
      </div>
    );
  }
  const burn = burnTone(figures.burnRateBasisPoints);
  const waiting = figures.pendingApprovals;
  return (
    <div className={GRID}>
      <StatCard label="Total grant awards" icon={Landmark} value={formatTakaExact(figures.totalAwardPoisha)} tabular footer={<Caption>Across all awards</Caption>} />
      <StatCard label="Total expenses" icon={ReceiptText} tone="attention" value={formatTakaExact(figures.totalSpentPoisha)} tabular footer={<Caption>Cumulative incurred</Caption>} spark={monthlySpent} />
      <StatCard
        label="Remaining balance"
        // bb-ink: Standard's one inverted card on Finance (decision 0014). FUI has no rule for it.
        className="bb-ink"
        icon={PiggyBank}
        tone={figures.remainingPoisha < 0 ? "danger" : "success"}
        value={formatTakaExact(figures.remainingPoisha)}
        tabular
        footer={<Caption>Total unspent</Caption>}
      />
      <StatCard
        label="Portfolio burn rate"
        icon={Gauge}
        tone={burn === "default" ? "accent" : burn}
        value={formatBasisPoints(figures.burnRateBasisPoints)}
        tabular
        progress={Math.min(100, figures.burnRateBasisPoints / 100)}
        footer={<Caption>Budget utilisation</Caption>}
      />
      <StatCard label="Active projects" icon={FlaskConical} value={String(figures.activeProjects)} tabular footer={<Caption>Funded grants</Caption>} />
      <StatCard
        label="Pending approvals"
        icon={CircleAlert}
        tone={waiting > 0 ? "attention" : "success"}
        value={String(waiting)}
        tabular
        href={figures.pendingRequests > 0 ? `${routes.expenseRequests}?tab=approvals` : undefined}
        footer={
          <Caption>
            {waiting > 0
              ? `Items awaiting review: ${figures.pendingExpenses} ${figures.pendingExpenses === 1 ? "expense" : "expenses"} (${formatTakaExact(figures.pendingExpensesPoisha)}), ${figures.pendingRequests} ${figures.pendingRequests === 1 ? "request" : "requests"} (${formatTakaExact(figures.pendingRequestsPoisha)})`
              : "Items awaiting review: none"}
          </Caption>
        }
      />
    </div>
  );
}
