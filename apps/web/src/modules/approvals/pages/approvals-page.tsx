"use client";

import { useCallback, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { CalendarCheck, CircleCheck } from "lucide-react";
import type { DocumentRequest, LeaveRequest } from "@big-brain/types";
import { EmptyState, Tabs, useToast } from "@big-brain/ui";
import { api } from "@/shared/api/client";
import { useResource } from "@/shared/data/use-resource";
import { useQueryParams } from "@/shared/nav/use-query-params";
import { useEntityFilter } from "@/shell/entity-filter";
import { PageHeader, usePageTitle } from "@/shell/page-header";
import { useShell } from "@/shell/shell-context";
import { NoAccess, RequireLevel } from "@/shell/states";
import { ApprovalsPanel } from "@/modules/finance/components/approvals-panel";
import { RequestSheet } from "@/modules/finance/components/request-sheet";
import { plural } from "@/modules/finance/components/request-stats";
import { select } from "@/modules/leave/components/leave-parts";
import { RequestActionButtons } from "@/modules/leave/components/request-actions";
import { RequestList } from "@/modules/leave/components/request-list";
import { LeaveRequestSheet } from "@/modules/leave/components/request-sheet";
import { useLeaveActions } from "@/modules/leave/components/use-leave-actions";
import { IssueSheet } from "@/modules/documents/components/issue-sheet";
import { routes } from "@/shared/nav/routes";
import { DocumentQueue } from "../components/document-queue";
import { ExpenseQueue } from "../components/expense-queue";

type Tab = "approve" | "pay" | "leave" | "documents" | "history";
const TABS: readonly Tab[] = ["approve", "pay", "leave", "documents", "history"];

/**
 * Approvals: everything waiting for a Superadmin in one place. Expense requests to approve and to pay,
 * leave and document requests to decide, and the full history. Each row carries its decision; a row opens the whole request.
 * Built from the theme's own components (Tabs, Table, buttons), so Standard and FUI each draw it their way.
 */
export default function ApprovalsPage() {
  return (
    <RequireLevel level="superadmin" fallback={<ApprovalsNoAccess />}>
      <Approvals />
    </RequireLevel>
  );
}

function ApprovalsNoAccess() {
  usePageTitle("Approvals");
  return <NoAccess>Approvals are for Superadmins.</NoAccess>;
}

function Approvals() {
  const { entity } = useEntityFilter();
  const { refreshUnread } = useShell();
  const [params, updateParams] = useQueryParams();
  const asked = params.get("tab") as Tab | null;
  const tab: Tab = asked && TABS.includes(asked) ? asked : "approve";
  const expenseId = params.get("id");
  const leaveId = params.get("request");
  const [version, setVersion] = useState(0);
  const router = useRouter();
  const { toast } = useToast();
  /** The document request being issued; the issue sheet stays open on it until it is closed. */
  const [issuing, setIssuing] = useState<DocumentRequest | null>(null);

  const expenses = useResource(() => api.finance.allRequests({ entity }), [entity]);
  const leave = useResource(() => api.leave.listRequests(), []);
  const documents = useResource(() => api.documents.requests(), []);

  // Loads again without the skeleton, so a decision does not make the page flash; the nav count follows.
  const refresh = useCallback(() => {
    setVersion((n) => n + 1);
    void api.finance.allRequests({ entity }).then(expenses.setData, () => expenses.reload());
    void api.leave.listRequests().then(leave.setData, () => leave.reload());
    void api.documents.requests().then(documents.setData, () => documents.reload());
    refreshUnread();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [entity, refreshUnread]);
  const leaveActions = useLeaveActions(refresh);

  const toApprove = select(expenses, (rows) => rows.filter((r) => r.status === "pending").sort((a, b) => a.submittedAt.localeCompare(b.submittedAt)));
  const toPay = select(expenses, (rows) => rows.filter((r) => r.status === "approved").sort((a, b) => a.submittedAt.localeCompare(b.submittedAt)));
  const leavePending = select(leave, (rows: LeaveRequest[]) => rows.filter((r) => r.status === "pending"));
  const leaveDecided = select(leave, (rows: LeaveRequest[]) => rows.filter((r) => r.status !== "pending"));
  const docsPending = select(documents, (rows: DocumentRequest[]) => rows.filter((r) => r.status === "pending").sort((a, b) => a.requestedAt.localeCompare(b.requestedAt)));
  const docsDecided = select(documents, (rows: DocumentRequest[]) => rows.filter((r) => r.status !== "pending"));
  const n = <T,>(r: { status: string; data?: T[] }) => (r.status === "ready" && r.data ? r.data.length : 0);
  const approveCount = n(toApprove);
  const payCount = n(toPay);
  const leaveCount = n(leavePending);
  const docsCount = n(docsPending);

  const setTab = (next: Tab) => updateParams({ tab: next === "approve" ? null : next });
  const openExpense = (id: string | null) => updateParams({ id });
  const openLeave = (id: string | null) => updateParams({ request: id });

  const panels: Record<Tab, ReactNode> = {
    approve: <ExpenseQueue key="approve" mode="approve" requests={toApprove} onRetry={expenses.reload} onOpen={openExpense} onChanged={refresh} />,
    pay: <ExpenseQueue key="pay" mode="pay" requests={toPay} onRetry={expenses.reload} onOpen={openExpense} onChanged={refresh} />,
    leave: (
      <RequestList
        requests={leavePending}
        onRetry={leave.reload}
        caption="Leave requests waiting for a decision"
        errorTitle="Could not load leave requests"
        showPerson
        onOpen={openLeave}
        meta={leave.status === "ready" ? `${leaveCount} waiting` : undefined}
        title="Leave requests to decide"
        titleMeta={`${plural(leaveCount, "request")} waiting`}
        actions={(r) => <RequestActionButtons request={r} actions={leaveActions} decide />}
        empty={
          <EmptyState icon={CircleCheck} tone="success" title="No leave waiting">
            New leave requests show here, soonest start first. You also get a notification.
          </EmptyState>
        }
      />
    ),
    documents: <DocumentQueue key="documents" mode="pending" requests={docsPending} onRetry={documents.reload} onIssue={setIssuing} onChanged={refresh} />,
    history: (
      <div className="flex flex-col gap-6">
        <ApprovalsPanel key={version} title="All expense requests" onOpen={(id) => openExpense(id)} onChanged={refresh} />
        <RequestList
          requests={leaveDecided}
          onRetry={leave.reload}
          caption="Decided leave requests"
          errorTitle="Could not load leave requests"
          showPerson
          onOpen={openLeave}
          meta={leave.status === "ready" ? plural(n(leaveDecided), "request") : undefined}
          title="Decided leave"
          titleMeta={plural(n(leaveDecided), "request")}
          actions={(r) => <RequestActionButtons request={r} actions={leaveActions} />}
          empty={
            <EmptyState icon={CalendarCheck} title="No decided leave yet">
              Approved, declined, withdrawn and cancelled leave shows here.
            </EmptyState>
          }
        />
        <DocumentQueue mode="decided" requests={docsDecided} onRetry={documents.reload} onIssue={setIssuing} onChanged={refresh} />
      </div>
    ),
  };

  const total = approveCount + payCount + leaveCount + docsCount;

  return (
    <>
      <PageHeader
        title="Approvals"
        description={
          expenses.status === "ready" && leave.status === "ready" && documents.status === "ready"
            ? total === 0
              ? "Nothing is waiting for you. New expense, leave and document requests show here."
              : `${plural(total, "item")} waiting for you: expense requests to approve and to pay, and leave and document requests to decide.`
            : "Expense requests to approve and to pay, and leave and document requests to decide."
        }
      />
      <Tabs
        label="Approvals"
        value={tab}
        onValueChange={(id) => setTab(id as Tab)}
        items={[
          { id: "approve", label: "Expenses to approve", count: approveCount > 0 ? approveCount : undefined, countAlert: true, countLabel: `${approveCount} to approve` },
          { id: "pay", label: "Expenses to pay", count: payCount > 0 ? payCount : undefined, countLabel: `${payCount} to pay` },
          { id: "leave", label: "Leave requests", count: leaveCount > 0 ? leaveCount : undefined, countAlert: true, countLabel: `${leaveCount} waiting` },
          { id: "documents", label: "Documents", count: docsCount > 0 ? docsCount : undefined, countAlert: true, countLabel: `${docsCount} waiting` },
          { id: "history", label: "History" },
        ]}
        className="mb-4"
        panelClassName="flex flex-col gap-4"
      >
        {panels[tab]}
      </Tabs>

      <RequestSheet id={expenseId} onClose={() => openExpense(null)} onChanged={refresh} onWithdrawn={() => {
        openExpense(null);
        refresh();
      }} />
      <LeaveRequestSheet id={leaveId} onClose={() => openLeave(null)} actions={leaveActions} version={version} />
      {leaveActions.modals}
      <IssueSheet
        open={issuing !== null}
        request={issuing}
        onClose={() => {
          setIssuing(null);
          refresh();
        }}
        onChanged={refresh}
        onOpenIssued={(record) => {
          setIssuing(null);
          refresh();
          toast({ tone: "success", title: "Document issued", description: "The person is told, and it shows in their documents." });
          router.push(`${routes.documentHub}?open=issued:${encodeURIComponent(record.id)}`);
        }}
      />
    </>
  );
}
