"use client";

import { useMemo, useState } from "react";
import { SearchX, Wallet, X } from "lucide-react";
import { Button, EmptyState, Select, Table } from "@big-brain/ui";
import { api } from "@/shared/api/client";
import { useResource } from "@/shared/data/use-resource";
import { useEntityFilter } from "@/shell/entity-filter";
import { AccountStats, AccountTotalsBar, accountColumns, sumAccountRows } from "./account-summary";
import { ErrorBlock } from "./request-cells";
import { plural, scopeName } from "./request-stats";

/** Value of the project filter for requests that are not for a project. */
const OTHER = "other";

/** Superadmin: every member's expense account per project, sorted by project. Filters run on the loaded rows. */
export function MemberAccountsPanel() {
  const { entity } = useEntityFilter();
  const [projectId, setProjectId] = useState("");
  const [dueOnly, setDueOnly] = useState(false);
  const account = useResource(() => api.finance.allAccounts({ entity }), [entity]);
  const all = useMemo(() => (account.status === "ready" ? account.data.rows : []), [account.status, account.data]);

  const rows = useMemo(
    () => all.filter((r) => (!projectId || (projectId === OTHER ? r.project === null : r.project?.id === projectId)) && (!dueOnly || r.duePoisha > 0)),
    [all, projectId, dueOnly],
  );
  const projects = useMemo(() => {
    const map = new Map<string, string>();
    for (const r of all) if (r.project) map.set(r.project.id, r.project.name);
    const list = [...map].map(([value, label]) => ({ value, label })).sort((a, b) => a.label.localeCompare(b.label));
    return all.some((r) => !r.project) ? [...list, { value: OTHER, label: "Other (not a project)" }] : list;
  }, [all]);
  const figures = account.status === "ready" ? sumAccountRows(rows) : null;
  const filtered = Boolean(projectId || dueOnly);
  const clearFilters = () => {
    setProjectId("");
    setDueOnly(false);
  };

  return (
    <section aria-label="Member accounts" className="flex flex-col gap-4">
      <AccountStats figures={figures} rows={rows} withPerson label="Account totals for the rows shown" />
      <div className="flex flex-wrap items-end gap-3">
        <Select label="Project" className="w-56" value={projectId} onChange={(e) => setProjectId(e.target.value)} options={[{ value: "", label: "All projects" }, ...projects]} />
        <Select
          label="Show"
          className="w-48"
          value={dueOnly ? "due" : "all"}
          onChange={(e) => setDueOnly(e.target.value === "due")}
          options={[
            { value: "all", label: "Everyone" },
            { value: "due", label: "Only with money due" },
          ]}
        />
        {/* Standard has Clear filters in the table card's head. */}
        {filtered ? (
          <Button variant="ghost" size="sm" icon={X} onClick={clearFilters} className="standard:hidden">
            Clear filters
          </Button>
        ) : null}
      </div>
      <Table
        caption="Member expense accounts by project"
        title="Member accounts"
        titleMeta={account.status === "ready" ? `${plural(rows.length, "account")} · ${plural(new Set(rows.filter((r) => r.duePoisha > 0).map((r) => r.person.id)).size, "member")} owed` : undefined}
        titleActions={
          filtered ? (
            <Button variant="ghost" size="sm" icon={X} onClick={clearFilters}>
              Clear filters
            </Button>
          ) : undefined
        }
        columns={accountColumns(true)}
        rows={rows}
        meta={account.status === "ready" ? `${plural(rows.length, "account")} · ${plural(new Set(rows.filter((r) => r.duePoisha > 0).map((r) => r.person.id)).size, "member")} owed · ${scopeName(entity)}` : undefined}
        getRowId={(r) => `${r.project?.id ?? OTHER}:${r.person.id}`}
        status={account.status === "loading" ? "loading" : account.status === "error" ? "error" : "ready"}
        error={account.status === "error" ? <ErrorBlock title="Could not load the accounts" message={account.error.message} onRetry={account.reload} /> : undefined}
        empty={
          filtered ? (
            <EmptyState
              icon={SearchX}
              title="No accounts match these filters"
              action={
                <Button icon={X} onClick={clearFilters}>
                  Clear filters
                </Button>
              }
            >
              Try another project, or show everyone.
            </EmptyState>
          ) : (
            <EmptyState icon={Wallet} title="No approved requests yet">
              Approved and paid requests add up here, per member and project.
            </EmptyState>
          )
        }
        footer={figures && rows.length > 0 ? <AccountTotalsBar figures={figures} /> : undefined}
      />
    </section>
  );
}
