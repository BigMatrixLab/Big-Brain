"use client";

import { useCallback, useState, type ReactNode } from "react";
import { Plus, SendHorizontal, Undo2 } from "lucide-react";
import type { ExpenseRequest } from "@big-brain/types";
import { formatTaka } from "@big-brain/shared";
import { Button, Tabs, useToast } from "@big-brain/ui";
import { api } from "@/shared/api/client";
import { useResource } from "@/shared/data/use-resource";
import { routes } from "@/shared/nav/routes";
import { useViewer } from "@/shared/session/viewer";
import { PageHeader } from "@/shell/page-header";
import { ApprovalsPanel } from "../components/approvals-panel";
import { MemberAccountsPanel } from "../components/member-accounts-panel";
import { MyAccountPanel } from "../components/my-account-panel";
import { MyRequestsPanel } from "../components/my-requests-panel";
import { RequestFormModal } from "../components/request-form-modal";
import { RequestSheet } from "../components/request-sheet";
import { useQueryParams } from "@/shared/nav/use-query-params";

type Tab = "mine" | "account" | "approvals" | "accounts";

const SUPERADMIN_TABS: readonly Tab[] = ["approvals", "accounts"];

/**
 * Expense requests (HANDOFF page 18). Everyone sends requests and sees their own expense account
 * (total, paid and due by project, separate from salary). Superadmins also approve, pay and see
 * every member's account.
 */
export default function ExpenseRequestsPage() {
  const { can } = useViewer();
  const { toast } = useToast();
  const [params, updateParams] = useQueryParams();
  const superadmin = can("superadmin");
  const asked = params.get("tab") as Tab | null;
  const tab: Tab = asked === "account" || (superadmin && asked && SUPERADMIN_TABS.includes(asked)) ? asked : "mine";
  const openId = params.get("id");
  const [formOpen, setFormOpen] = useState(false);
  // Bumped after any change, so the panels that are not the requester's own list reload.
  const [version, setVersion] = useState(0);

  const mine = useResource(() => api.finance.myRequests(), []);
  const pendingCount = useResource(() => (superadmin ? api.finance.allRequests({ status: "pending" }).then((r) => r.length) : Promise.resolve(0)), [superadmin]);

  const setParams = useCallback(
    (next: { tab?: Tab; id?: string | null }) => {
      const patch: Record<string, string | null> = {};
      if (next.tab !== undefined) patch.tab = next.tab === "mine" ? null : next.tab;
      if (next.id !== undefined) patch.id = next.id;
      updateParams(patch);
    },
    [updateParams],
  );

  const replaceInMine = (updated: ExpenseRequest) => mine.setData((rows) => rows.map((r) => (r.id === updated.id ? updated : r)));

  const refresh = () => {
    setVersion((n) => n + 1);
    if (superadmin) pendingCount.reload();
  };

  const open = (id: string) => setParams({ id });
  const panels: Record<Tab, ReactNode> = {
    mine: <MyRequestsPanel mine={mine} onOpen={open} onNew={() => setFormOpen(true)} />,
    account: <MyAccountPanel key={version} />,
    approvals: <ApprovalsPanel key={version} onOpen={open} onChanged={refresh} />,
    accounts: <MemberAccountsPanel key={version} />,
  };

  return (
    <div className="bb-cq">
      <PageHeader
        title="Expense requests"
        breadcrumbs={superadmin ? [{ label: "Finance", href: routes.finance }] : undefined}
        description="Ask for money for project work: data collection, transport, equipment and more. A Superadmin approves it and pays you."
        actions={
          <Button variant="solid" icon={Plus} onClick={() => setFormOpen(true)}>
            New request
          </Button>
        }
      />
      <Tabs
        label="Expense requests"
        value={tab}
        onValueChange={(id) => setParams({ tab: id as Tab })}
        items={[
          { id: "mine", label: "My requests", count: mine.status === "ready" ? mine.data.length : undefined },
          { id: "account", label: "My account" },
          ...(superadmin
            ? [
                {
                  id: "approvals",
                  label: "Approvals",
                  count: pendingCount.status === "ready" && pendingCount.data > 0 ? pendingCount.data : undefined,
                  countAlert: true,
                  countLabel: pendingCount.status === "ready" ? `${pendingCount.data} pending` : undefined,
                },
                { id: "accounts", label: "Member accounts" },
              ]
            : []),
        ]}
        className="mb-4"
        panelClassName="flex flex-col gap-4"
      >
        {panels[tab]}
      </Tabs>

      <RequestFormModal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        onSubmitted={(created) => {
          setFormOpen(false);
          mine.setData((rows) => [created, ...rows]);
          refresh();
          toast({ tone: "success", icon: SendHorizontal, title: `${created.reference} sent`, description: `${formatTaka(created.amountPoisha)} for ${created.purpose}. You will be notified when it is decided.` });
        }}
      />
      <RequestSheet
        id={openId}
        onClose={() => setParams({ id: null })}
        onChanged={(updated) => {
          replaceInMine(updated);
          refresh();
        }}
        onWithdrawn={(withdrawn) => {
          setParams({ id: null });
          mine.setData((rows) => rows.filter((r) => r.id !== withdrawn.id));
          refresh();
          toast({
            tone: "info",
            icon: Undo2,
            title: `${withdrawn.reference} withdrawn`,
            onUndo: () => {
              void api.finance.restoreRequest(withdrawn.id).then(
                (restored) => {
                  mine.setData((rows) => [restored, ...rows].sort((a, b) => b.submittedAt.localeCompare(a.submittedAt)));
                  refresh();
                },
                () => toast({ tone: "danger", title: "Could not bring it back", description: "Reload the page and try again." }),
              );
            },
          });
        }}
      />
    </div>
  );
}
