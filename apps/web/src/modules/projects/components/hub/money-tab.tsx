"use client";

import Link from "next/link";
import { Banknote, CircleCheck, Landmark, PiggyBank, ReceiptText, Wallet } from "lucide-react";
import type { Project, ProjectMoney, ProjectMoneyFund, ProjectMoneyRequest } from "@big-brain/types";
import { formatDayKey, formatTaka, formatTakaCompact } from "@big-brain/shared";
import { EmptyState, Panel, StatCard, StatusTag, cx } from "@big-brain/ui";
import { api } from "@/shared/api/client";
import { useResource } from "@/shared/data/use-resource";
import { routes } from "@/shared/nav/routes";
import { useAppearance } from "@/shared/theme/theme-provider";
import { ROW_LINK, ViewAllFoot } from "@/modules/dashboards/components/pieces";
import { TabData } from "@/modules/people/components/profile/profile-parts";

/** The Money tab: the funds that pay for the project and its expense requests. Superadmins only (the tab is hidden for others and the API refuses them). */
export function MoneyTab({ project }: { project: Project }) {
  const money = useResource(() => api.projects.money(project.id), [project.id]);
  return (
    <TabData resource={money} label={`the money of ${project.name}`}>
      {(data) => <MoneyBody money={data} name={project.name} />}
    </TabData>
  );
}

function MoneyBody({ money, name }: { money: ProjectMoney; name: string }) {
  return (
    <div className="flex flex-col gap-6">
      {money.funds.length === 0 ? (
        <EmptyState icon={PiggyBank} title="No fund linked yet" panel headingLevel={2}>
          {name} has no fund yet. A fund that names this project in Finance shows here.
        </EmptyState>
      ) : (
        <FundTotals money={money} />
      )}
      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-3">
        <RequestsPanel requests={money.requests} className="lg:col-span-2" />
        <FundsPanel funds={money.funds} />
      </div>
    </div>
  );
}

/** Award, received, spent and remaining across the linked funds, as on a fund's own page. */
function FundTotals({ money }: { money: ProjectMoney }) {
  // FUI shows "৳45 lakh" in the KPI cards, as the fund page does; the exact amounts are in the lists. Standard keeps the full figure.
  const fui = useAppearance().theme === "fui";
  const show = (poisha: number) => (fui ? formatTakaCompact(poisha) : formatTaka(poisha));
  const spentPct = money.awardPoisha > 0 ? Math.round((money.spentPoisha * 100) / money.awardPoisha) : 0;
  // Standard's KPI bars: a share of the award. No bar without an award.
  const ofAward = (poisha: number) => (money.awardPoisha > 0 ? Math.round((poisha * 100) / money.awardPoisha) : undefined);
  return (
    <section aria-label="Fund totals" className="grid grid-cols-1 gap-3 sm:grid-cols-2 sm:gap-4 xl:grid-cols-4">
      <StatCard label="Total award" icon={Landmark} value={show(money.awardPoisha)} tabular footer={<span className="bb-muted">{money.funds.length === 1 ? "One fund" : `${money.funds.length} funds`}</span>} />
      <StatCard
        label="Received"
        icon={Banknote}
        tone="success"
        value={show(money.receivedPoisha)}
        tabular
        meter={ofAward(money.receivedPoisha)}
        footer={<span className="bb-muted">{formatTaka(money.balancePoisha)} in hand now</span>}
      />
      <StatCard
        label="Total spent"
        icon={ReceiptText}
        tone="attention"
        value={show(money.spentPoisha)}
        tabular
        meter={ofAward(money.spentPoisha)}
        footer={<span className="bb-muted">{spentPct}% of the award</span>}
      />
      <StatCard
        label="Remaining"
        icon={Wallet}
        tone={money.remainingPoisha < 0 ? "danger" : "accent"}
        value={show(money.remainingPoisha)}
        tabular
        meter={ofAward(Math.max(0, money.remainingPoisha))}
        footer={
          <span className="bb-muted">
            {formatTaka(money.pendingPoisha)} waiting, {formatTaka(money.approvedUnpaidPoisha)} not yet paid
          </span>
        }
      />
    </section>
  );
}

function FundsPanel({ funds }: { funds: ProjectMoneyFund[] }) {
  return (
    <Panel title="Funds" icon={PiggyBank} headingLevel={2} meta={`${funds.length}`} bodyClassName="standard:p-1.5">
      {funds.length === 0 ? (
        <EmptyState icon={PiggyBank} title="No fund linked" headingLevel={3}>
          Funds that pay for this project show here.
        </EmptyState>
      ) : (
        <ul className="m-0 flex list-none flex-col p-0" aria-label="Funds">
          {funds.map((f) => (
            <li key={f.id}>
              <Link href={routes.fund(f.id)} className={cx(ROW_LINK, "flex-wrap")}>
                <span className="flex min-w-0 flex-1 basis-40 flex-col gap-0.5">
                  <span className="bb-row__title type-ui font-semibold">{f.name}</span>
                  <span className="bb-row__meta bb-muted type-meta bb-mono">
                    {formatTaka(f.awardPoisha)} award, {formatTaka(f.receivedPoisha)} received, {formatTaka(f.spentPoisha)} spent, {formatTaka(f.remainingPoisha)} remaining
                  </span>
                </span>
                {f.status === "closed" ? <StatusTag tone="neutral" icon={CircleCheck} onPanel>Closed</StatusTag> : <StatusTag tone="done" icon={CircleCheck} onPanel>Active</StatusTag>}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}

function RequestsPanel({ requests, className }: { requests: ProjectMoneyRequest[]; className?: string }) {
  return (
    <Panel title="Expense requests" icon={ReceiptText} headingLevel={2} meta={`${requests.length}`} className={className} bodyClassName="standard:p-1.5">
      {requests.length === 0 ? (
        <EmptyState icon={ReceiptText} title="No expense requests" headingLevel={3}>
          Requests made for this project show here, newest first.
        </EmptyState>
      ) : (
        <ul className="m-0 flex list-none flex-col p-0" aria-label="Expense requests">
          {requests.map((r) => (
            <li key={r.id}>
              <Link href={routes.expenseRequest(r.id)} className={cx(ROW_LINK, "flex-wrap")}>
                <span className="flex min-w-0 flex-1 basis-40 flex-col gap-0.5">
                  <span className="bb-row__title type-ui font-semibold">
                    <span className="bb-mono">{r.reference}</span> {r.purpose}
                  </span>
                  <span className="bb-row__meta bb-muted type-meta">
                    {r.requester.name} · {formatDayKey(r.expenseDate)}
                  </span>
                </span>
                <span className="bb-mono type-ui">{formatTaka(r.amountPoisha)}</span>
                <StatusTag status={r.status} onPanel />
              </Link>
            </li>
          ))}
        </ul>
      )}
      <ViewAllFoot href={routes.expenseRequests}>Open expense requests</ViewAllFoot>
    </Panel>
  );
}
