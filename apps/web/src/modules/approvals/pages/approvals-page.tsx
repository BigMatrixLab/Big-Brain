"use client";

import { useCallback, useState, type ReactNode } from "react";
import { CalendarCheck, CircleCheck } from "lucide-react";
import type { LeaveRequest } from "@big-brain/types";
import { EmptyState, Tabs } from "@big-brain/ui";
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
import { ExpenseQueue } from "../components/expense-queue";

type Tab = "approve" | "pay" | "leave" | "history";
const TABS: readonly Tab[] = ["approve", "pay", "leave", "history"];

/**
 * Approvals: everything waiting for a Superadmin in one place. Expense requests to approve and to pay,
 * leave to decide, and the full history. Each row carries its decision; a row opens the whole request.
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

  const expenses = useResource(() => api.finance.allRequests({ entity }), [entity]);
  const leave = useResource(() => api.leave.listRequests(), []);

  // Loads again without the skeleton, so a decision does not make the page flash; the nav count follows.
  const refresh = useCallback(() => {
    setVersion((n) => n + 1);
    void api.finance.allRequests({ entity }).then(expenses.setData, () => expenses.reload());
    void api.leave.listRequests().then(leave.setData, () => leave.reload());
    refreshUnread();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [entity, refreshUnread]);
  const leaveActions = useLeaveActions(refresh);

  const toApprove = select(expenses, (rows) => rows.filter((r) => r.status === "pending").sort((a, b) => a.submittedAt.localeCompare(b.submittedAt)));
  const toPay = select(expenses, (rows) => rows.filter((r) => r.status === "approved").sort((a, b) => a.submittedAt.localeCompare(b.submittedAt)));
  const leavePending = select(leave, (rows: LeaveRequest[]) => rows.filter((r) => r.status === "pending"));
  const leaveDecided = select(leave, (rows: LeaveRequest[]) => rows.filter((r) => r.status !== "pending"));
  const n = <T,>(r: { status: string; data?: T[] }) => (r.status === "ready" && r.data ? r.data.length : 0);
  const approveCount = n(toApprove);
  const payCount = n(toPay);
  const leaveCount = n(leavePending);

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
      </div>
    ),
  };

  const total = approveCount + payCount + leaveCount;

  return (
    <>
      <PageHeader
        title="Approvals"
        description={
          expenses.status === "ready" && leave.status === "ready"
            ? total === 0
              ? "Nothing is waiting for you. New expense and leave requests show here."
              : `${plural(total, "item")} waiting for you: expense requests to approve and to pay, and leave to decide.`
            : "Expense requests to approve and to pay, and leave to decide."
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
    </>
  );
}
