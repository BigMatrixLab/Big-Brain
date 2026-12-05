"use client";

import Link from "next/link";
import { ReceiptText, Wallet } from "lucide-react";
import type { PersonMoney } from "@big-brain/types";
import { formatDayKey, formatTaka } from "@big-brain/shared";
import { EmptyState, Panel, cx } from "@big-brain/ui";
import { api } from "@/shared/api/client";
import { useResource } from "@/shared/data/use-resource";
import { routes } from "@/shared/nav/routes";
import { ROW_LINK, ViewAllFoot } from "@/modules/dashboards/components/pieces";
import { StatusCell, requestMeta } from "@/modules/finance/components/request-cells";
import { TabData } from "./profile-parts";

export function MoneyTab({ personId, first }: { personId: string; first: string }) {
  const money = useResource(() => api.people.profileMoney(personId), [personId]);
  return (
    <TabData resource={money} label="their money">
      {(data) => <MoneyBody money={data} first={first} />}
    </TabData>
  );
}

function MoneyBody({ money, first }: { money: PersonMoney; first: string }) {
  const { account, requests } = money;
  return (
    <div className="bb-split grid grid-cols-1 items-start gap-5 lg:grid-cols-3">
      <div className="flex min-w-0 flex-col gap-5 lg:col-span-2">
        <Panel title="Expense requests" icon={ReceiptText} meta={`${requests.length}`}>
          {requests.length === 0 ? (
            <EmptyState icon={ReceiptText} title="No expense requests" headingLevel={4}>
              {first} has not asked for money yet.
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
                        {requestMeta(r)} · {formatDayKey(r.expenseDate)}
                      </span>
                    </span>
                    <span className="bb-mono type-ui">{formatTaka(r.amountPoisha)}</span>
                    <StatusCell r={r} />
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>
      <Panel title="Member account" icon={Wallet}>
        {account.rows.length === 0 ? (
          <EmptyState icon={Wallet} title="Nothing in the account" headingLevel={4}>
            Approved and paid requests show here by project.
          </EmptyState>
        ) : (
          <div className="flex flex-col gap-4">
            <dl className="bb-logfacts">
              <div>
                <dt>Total</dt>
                <dd className="bb-mono">{formatTaka(account.totalPoisha)}</dd>
              </div>
              <div>
                <dt>Paid</dt>
                <dd className="bb-mono">{formatTaka(account.paidPoisha)}</dd>
              </div>
              <div>
                <dt>Due</dt>
                <dd className="bb-mono">{formatTaka(account.duePoisha)}</dd>
              </div>
            </dl>
            <ul className="m-0 flex list-none flex-col p-0" aria-label="By project">
              {account.rows.map((row) => (
                <li key={row.project?.id ?? "other"} className="flex min-h-11 flex-col justify-center gap-0.5 border-t border-separator py-2 first:border-t-0">
                  <span className="type-ui font-semibold text-text">{row.project?.name ?? "Other"}</span>
                  <span className="bb-muted type-meta bb-mono">
                    {formatTaka(row.totalPoisha)} total, {formatTaka(row.paidPoisha)} paid, {formatTaka(row.duePoisha)} due
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )}
        <ViewAllFoot href={routes.expenseRequests}>Open expense requests</ViewAllFoot>
      </Panel>
    </div>
  );
}
