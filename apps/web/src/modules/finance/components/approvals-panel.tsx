"use client";

import { useMemo, useState } from "react";
import { Check, CircleCheck, SearchX, X } from "lucide-react";
import type { ExpenseRequest, ExpenseRequestStatus, RequestCategory } from "@big-brain/types";
import { EXPENSE_CATEGORY_LABEL, formatShortDate, formatTaka, REQUEST_CATEGORIES } from "@big-brain/shared";
import { Button, EmptyState, Select, Table, useToast, type TableColumn } from "@big-brain/ui";
import { api } from "@/shared/api/client";
import { useResource } from "@/shared/data/use-resource";
import { useViewer } from "@/shared/session/viewer";
import { useEntityFilter } from "@/shell/entity-filter";
import { approvable, sortForApprovals } from "../lib/finance-view";
import { ErrorBlock, requestMeta, StatusCell } from "./request-cells";
import { ApprovalStats, plural, scopeName, useFui } from "./request-stats";
import { PersonLink } from "@/shared/people/person-link";

const STATUS_FILTER: { value: "" | ExpenseRequestStatus; label: string }[] = [
  { value: "", label: "All statuses" },
  { value: "pending", label: "Pending" },
  { value: "approved", label: "Approved, not paid" },
  { value: "rejected", label: "Rejected" },
  { value: "paid", label: "Paid" },
];

/** Value of the project filter for requests that are not for a project. */
const OTHER = "other";

/** Superadmin list of everyone's requests: pending first, bulk approve, filters by status, project and category. */
export function ApprovalsPanel({ onOpen, onChanged, title = "Requests to approve" }: { onOpen: (id: string) => void; onChanged: () => void; title?: string }) {
  const { viewer } = useViewer();
  const { entity } = useEntityFilter();
  const { toast } = useToast();
  const fui = useFui();
  const [status, setStatus] = useState<"" | ExpenseRequestStatus>("");
  const [projectId, setProjectId] = useState("");
  const [category, setCategory] = useState<"" | RequestCategory>("");
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [approving, setApproving] = useState(false);
  const all = useResource(() => api.finance.allRequests({ entity }), [entity]);

  const rows = useMemo(() => {
    if (all.status !== "ready") return [];
    return sortForApprovals(
      all.data.filter(
        (r) =>
          (!status || r.status === status) &&
          (!category || r.category === category) &&
          (!projectId || (projectId === OTHER ? r.project === null : r.project?.id === projectId)),
      ),
    );
  }, [all.status, all.data, status, projectId, category]);
  const projects = useMemo(() => {
    if (all.status !== "ready") return [];
    const map = new Map<string, string>();
    for (const r of all.data) if (r.project) map.set(r.project.id, r.project.name);
    const list = [...map].map(([value, label]) => ({ value, label })).sort((a, b) => a.label.localeCompare(b.label));
    return all.data.some((r) => !r.project) ? [...list, { value: OTHER, label: "Other (not a project)" }] : list;
  }, [all.status, all.data]);
  const filtered = Boolean(status || projectId || category);
  const clearFilters = () => {
    setStatus("");
    setProjectId("");
    setCategory("");
  };

  const bulkApprove = async (chosen: ExpenseRequest[], clear: () => void) => {
    const { ok, skipped } = approvable(chosen, viewer);
    if (ok.length === 0) return;
    setApproving(true);
    let done = 0;
    const failed: string[] = [];
    for (const r of ok) {
      try {
        await api.finance.approveRequest(r.id);
        done += 1;
      } catch {
        failed.push(r.reference);
      }
    }
    setApproving(false);
    clear();
    all.reload();
    onChanged();
    toast({
      tone: failed.length ? "attention" : "success",
      icon: CircleCheck,
      title: `Approved ${done} ${done === 1 ? "request" : "requests"}`,
      description:
        [skipped.length ? `${skipped.length} not pending or your own, left as they were.` : "", failed.length ? `Could not approve ${failed.join(", ")}. Try them again.` : ""]
          .filter(Boolean)
          .join(" ") || "The amounts are now due in each person's expense account. Mark them paid once the money is sent.",
    });
  };

  const columns: TableColumn<ExpenseRequest>[] = [
    { id: "ref", header: "Request", sortValue: (r) => r.reference, cell: (r) => <span className="bb-mono whitespace-nowrap">{r.reference}</span> },
    {
      id: "who",
      header: "Requested by",
      sortValue: (r) => r.requester.name,
      cell: (r) => (
        <span className="flex flex-col whitespace-nowrap">
          <PersonLink person={r.requester} colored />
          <span className="bb-muted type-meta">{r.requester.role.name}</span>
        </span>
      ),
    },
    {
      id: "purpose",
      header: "Purpose",
      sortValue: (r) => r.purpose.toLowerCase(),
      cell: (r) => (
        <span className="flex min-w-[12rem] flex-col">
          <span className="text-text">{r.purpose}</span>
          <span className="bb-muted type-meta">
            {requestMeta(r)} · {r.entityId === "lab" ? "Lab" : "Company"}
          </span>
        </span>
      ),
    },
    { id: "submitted", header: "Submitted", sortValue: (r) => r.submittedAt, firstSortDirection: "descending", cell: (r) => <span className="whitespace-nowrap">{formatShortDate(r.submittedAt)}</span> },
    { id: "amount", header: "Amount", numeric: true, sortValue: (r) => r.amountPoisha, cell: (r) => formatTaka(r.amountPoisha) },
    { id: "status", header: "Status", sortValue: (r) => r.status, cell: (r) => <StatusCell r={r} /> },
  ];

  return (
    <section aria-label="Approvals" className="flex flex-col gap-3 fui:gap-4">
      {fui && all.status !== "error" ? <ApprovalStats rows={all.status === "ready" ? all.data : null} entity={entity} /> : null}
      <div className="flex flex-wrap items-end gap-3">
        <Select label="Status" className="w-48" value={status} onChange={(e) => setStatus(e.target.value as "" | ExpenseRequestStatus)} options={STATUS_FILTER} />
        <Select label="Project" className="w-48" value={projectId} onChange={(e) => setProjectId(e.target.value)} options={[{ value: "", label: "All projects" }, ...projects]} />
        <Select
          label="Category"
          className="w-48"
          value={category}
          onChange={(e) => setCategory(e.target.value as "" | RequestCategory)}
          options={[{ value: "", label: "All categories" }, ...REQUEST_CATEGORIES.map((c) => ({ value: c, label: EXPENSE_CATEGORY_LABEL[c] }))]}
        />
        {/* Standard has Clear filters in the table card's head. */}
        {filtered ? (
          <Button variant="ghost" size="sm" icon={X} onClick={clearFilters} className="standard:hidden">
            Clear filters
          </Button>
        ) : null}
      </div>
      <Table
        caption="Expense requests to approve"
        // Standard's card head, as on the Dashboard's tables: the title, the count and Clear filters.
        title={title}
        titleMeta={all.status === "ready" ? `${plural(rows.length, "request")}${filtered ? " shown" : ""} · ${rows.filter((r) => r.status === "pending").length} pending` : undefined}
        titleActions={
          filtered ? (
            <Button variant="ghost" size="sm" icon={X} onClick={clearFilters}>
              Clear filters
            </Button>
          ) : undefined
        }
        columns={columns}
        rows={rows}
        meta={
          all.status === "ready"
            ? `${plural(rows.length, "request")}${filtered ? " shown" : ""} · ${rows.filter((r) => r.status === "pending").length} pending · Pending first · ${scopeName(entity)}`
            : undefined
        }
        getRowId={(r) => r.id}
        getRowLabel={(r) => `${r.reference}, ${r.requester.name}`}
        selectable
        selectedIds={selected}
        onSelectionChange={setSelected}
        bulkActions={(chosen, clear) => {
          const count = approvable(chosen, viewer).ok.length;
          return (
            <Button size="sm" icon={Check} onClick={() => bulkApprove(chosen, clear)} disabled={count === 0} busy={approving} busyLabel="Approving...">
              {count === 0 ? "None pending" : `Approve ${count} pending`}
            </Button>
          );
        }}
        onRowClick={(r) => onOpen(r.id)}
        status={all.status === "loading" ? "loading" : all.status === "error" ? "error" : "ready"}
        error={all.status === "error" ? <ErrorBlock message={all.error.message} onRetry={all.reload} /> : undefined}
        empty={
          filtered ? (
            <EmptyState
              icon={SearchX}
              title="No requests match these filters"
              action={
                <Button icon={X} onClick={clearFilters}>
                  Clear filters
                </Button>
              }
            >
              Try another status, project or category.
            </EmptyState>
          ) : (
            <EmptyState icon={CircleCheck} tone="success" title="Nothing to approve">
              New expense requests from the team appear here.
            </EmptyState>
          )
        }
      />
    </section>
  );
}
