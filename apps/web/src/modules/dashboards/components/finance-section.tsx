"use client";

import { Fragment, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { CircleCheck, ReceiptText, Wallet } from "lucide-react";
import type { DashboardDocument, DashboardFund, EntityDashboard } from "@big-brain/types";
import { formatShortDate, formatTaka } from "@big-brain/shared";
import { Avatar, cx, DocumentList, EmptyState, FundSummary, Panel, RoleName, type DocumentItem } from "@big-brain/ui";
import { routes } from "@/shared/nav/routes";
import { ROW_LINK, ViewAllLink } from "../components/pieces";
import { plural } from "../lib/dashboard-format";
import { drilldown, linkName } from "../lib/drilldown";
import Link from "next/link";
import { scopeName } from "../lib/scope-name";
import { balanceColumns } from "../lib/balance-columns";
import { Section } from "./dashboard-section";

function toDocumentItem(doc: DashboardDocument): DocumentItem {
  return {
    id: doc.id,
    title: `${doc.title}, ${doc.issuedTo.name}`,
    kind: doc.kind,
    referenceNumber: doc.referenceNumber,
    entity: doc.entityId,
    issuedAt: doc.issuedAt,
    status: "issued",
    href: `${routes.documentHub}?id=${encodeURIComponent(doc.id)}`,
  };
}

function FundCard({ fund, className }: { fund: DashboardFund; className?: string }) {
  const router = useRouter();
  return (
    <FundSummary
      name={fund.name}
      entity={fund.entityId}
      kind={fund.kind}
      totalPoisha={fund.totalPoisha}
      spentPoisha={fund.spentPoisha}
      heads={fund.heads.map((h) => ({ ...h }))}
      closedThrough={fund.closedThrough ?? undefined}
      // The finance section is Superadmin-only, so the viewer can reopen months.
      reopenHref={`${routes.finance}#months`}
      onViewAll={() => router.push(routes.fund(fund.id))}
      className={className}
    />
  );
}

/** Superadmins only: funds, approvals waiting and recent documents. Never rendered for Admins. */
export function FinanceSection({ data }: { data: EntityDashboard }) {
  const funds = data.finance?.funds ?? [];
  const approvals = data.approvals ?? [];
  const documents = data.recentDocuments ?? [];
  const scope = scopeName(data.entity);
  const approvalsPanel = (
    <Panel
      title="Approvals waiting"
      headingLevel={3}
      icon={ReceiptText}
      iconTone="attention"
      meta={approvals.length > 0 ? plural(approvals.length, "request") : undefined}
      actions={<ViewAllLink href={routes.expenseRequests} label="View all expense requests" />}
    >
      {approvals.length === 0 ? (
        <EmptyState icon={CircleCheck} tone="success" title="No requests waiting">
          New expense requests in {scope} show up here for approval.
        </EmptyState>
      ) : (
        // List rows, as Home's Approvals: no cards inside the card.
        <div className="flex flex-col gap-1">
          <ul className="m-0 flex list-none flex-col p-0" aria-label="Expense requests waiting">
            {approvals.map((request) => (
              <li key={request.id}>
                <Link href={routes.expenseRequest(request.id)} className={cx(ROW_LINK, "is-due-soon")}>
                  <Avatar name={request.requester.name} color={request.requester.role.color} src={request.requester.avatarUrl} size="sm" />
                  <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                    <span className="flex min-w-0 items-baseline justify-between gap-3">
                      <span className="bb-row__title type-ui truncate">
                        <span className="font-semibold">{request.purpose}</span>
                      </span>
                      <span className="bb-row__amount bb-mono shrink-0 tabular-nums standard:type-ui">
                        <span className="bb-sr">, </span>
                        <span className="font-semibold">{formatTaka(request.amountPoisha)}</span>
                      </span>
                    </span>
                    <span className="bb-row__meta bb-muted type-meta truncate">
                      <span className="bb-row__ref bb-mono">{request.reference}</span>
                      <span aria-hidden> · </span>
                      <span className="bb-sr">, from </span>
                      <RoleName name={request.requester.name} color={request.requester.role.color} />
                      {request.project ? (
                        <>
                          <span aria-hidden> · </span>
                          <span className="bb-sr">, for </span>
                          {request.project.name}
                        </>
                      ) : null}
                      <span aria-hidden> · </span>
                      <span className="bb-sr">, sent </span>
                      {formatShortDate(request.submittedAt)}
                    </span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
          <p className="bb-rowtotal bb-muted m-0 flex flex-wrap justify-between gap-2 standard:type-meta standard:px-3 standard:pt-1 standard:pb-2">
            <Link href={drilldown.approvals()} className="bb-link" aria-label={linkName(approvals.length, "request waiting", "requests waiting")}>
              {plural(approvals.length, "request")} waiting
            </Link>
            <span className="bb-mono tabular-nums">{formatTaka(approvals.reduce((sum, r) => sum + r.amountPoisha, 0))}</span>
          </p>
        </div>
      )}
    </Panel>
  );
  const documentsCard = (
    <DocumentList
      title="Recent documents"
      documents={documents.map(toDocumentItem)}
      headAction={<ViewAllLink href={routes.documentHub} label="View all documents" />}
      emptyTitle="No documents issued lately"
      emptyText={`Documents issued in ${scope} in the last 14 days show up here.`}
    />
  );

  // One set of two stacks for every card in the section: funds first, then
  // approvals and documents. Each card goes to the shorter stack so far, so
  // cards in a column follow one another with no gap between them.
  const cards: { key: string; size: number; node: ReactNode }[] = [
    ...funds.map((fund) => ({ key: fund.id, size: 4 + fund.heads.length, node: <FundCard fund={fund} /> })),
    { key: "approvals", size: 3 + Math.max(1, approvals.length), node: approvalsPanel },
    { key: "documents", size: 3 + Math.max(1, documents.length), node: documentsCard },
  ];

  return (
    <Section id="finance" title="Finance and documents" actions={<ViewAllLink href={routes.finance} label="View all of Finance" />}>
      {funds.length === 0 ? (
        <EmptyState
          icon={Wallet}
          title="No funds yet"
          panel
          action={
            <Link href={routes.finance} className="bb-btn bb-btn--secondary">
              Go to Finance
            </Link>
          }
        >
          Funds for {scope} show up here with their budget, spending and what is left.
        </EmptyState>
      ) : null}
      <div className="bb-split bb-split--even grid grid-cols-1 items-start gap-6 lg:grid-cols-2">
        {balanceColumns(cards, (card) => card.size).map((column, i) => (
          <div key={i} className="flex min-w-0 flex-col gap-6">
            {column.map((card) => (
              <Fragment key={card.key}>{card.node}</Fragment>
            ))}
          </div>
        ))}
      </div>
    </Section>
  );
}
