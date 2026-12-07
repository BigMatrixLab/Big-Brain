"use client";

import { Wallet } from "lucide-react";
import { EmptyState, Note, Table } from "@big-brain/ui";
import { api } from "@/shared/api/client";
import { useResource } from "@/shared/data/use-resource";
import { AccountStats, AccountTotalsBar, accountColumns } from "./account-summary";
import { ErrorBlock } from "./request-cells";
import { plural } from "./request-stats";

/** The signed-in person's expense account: total, paid and due, by project. Separate from salary. */
export function MyAccountPanel() {
  const account = useResource(() => api.finance.myAccount(), []);
  const data = account.status === "ready" ? account.data : null;

  return (
    <section aria-label="My expense account" className="flex flex-col gap-4">
      <Note size="body">Money owed to you for approved requests, by project. It is kept apart from your salary and never added to it.</Note>
      <AccountStats figures={data} rows={data?.rows} label="My account totals" />
      <Table
        caption="My expense account by project"
        title="By project"
        titleMeta={data ? plural(data.rows.length, "project") : undefined}
        columns={accountColumns(false)}
        rows={data?.rows ?? []}
        meta={data ? `${plural(data.rows.length, "project")} · Kept apart from salary` : undefined}
        getRowId={(r) => r.project?.id ?? "other"}
        status={account.status === "loading" ? "loading" : account.status === "error" ? "error" : "ready"}
        loadingRows={3}
        error={account.status === "error" ? <ErrorBlock title="Could not load your account" message={account.error.message} onRetry={account.reload} /> : undefined}
        empty={
          <EmptyState icon={Wallet} title="Nothing approved yet">
            Once a Superadmin approves one of your requests, the amount shows here as due until it is paid.
          </EmptyState>
        }
        footer={data && data.rows.length > 0 ? <AccountTotalsBar figures={data} /> : undefined}
      />
    </section>
  );
}
