"use client";

import { useCallback, useMemo, useState } from "react";
import { Check, CircleCheck, CircleX, Plus, ReceiptText, RotateCcw, SearchX, SendHorizontal, Undo2, X } from "lucide-react";
import type { ExpenseRequest, ExpenseRequestStatus } from "@big-brain/types";
import { formatDate, formatShortDate, formatTaka } from "@big-brain/shared";
import { Button, EmptyState, ExpenseRequest as ExpenseRequestCard, RoleName, Select, StatusTag, Table, Tabs, useToast, type TableColumn } from "@big-brain/ui";
import { api } from "@/shared/api/client";
import { useResource, type ResourceResult } from "@/shared/data/use-resource";
import { routes } from "@/shared/nav/routes";
import { useViewer } from "@/shared/session/viewer";
import { useEntityFilter } from "@/shell/entity-filter";
import { PageHeader } from "@/shell/page-header";
import { toRequestData } from "../components/request-data";
import { RequestFormModal } from "../components/request-form-modal";
import { RequestSheet } from "../components/request-sheet";
import { useQueryParams } from "../components/use-query-param";
import { approvable, sortForApprovals } from "../lib/finance-view";

type Tab = "mine" | "approvals";

function day(key: string): string {
  return formatDate(`${key}T12:00:00+06:00`);
}

function StatusCell({ r }: { r: ExpenseRequest }) {
  return (
    <span className="flex flex-col items-start gap-1">
      <StatusTag status={r.status} />
      {r.status === "paid" && r.paidAt ? <span className="bb-muted type-meta whitespace-nowrap">{formatShortDate(r.paidAt)}</span> : null}
      {r.status === "approved" ? <span className="bb-muted type-meta whitespace-nowrap">Waiting for payment</span> : null}
    </span>
  );
}

function ErrorBlock({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <EmptyState
      alert
      icon={CircleX}
      title="Could not load requests"
      className="bb-empty--danger"
      action={
        <Button icon={RotateCcw} onClick={onRetry}>
          Retry
        </Button>
      }
    >
      {message}
    </EmptyState>
  );
}

/** Expense requests (HANDOFF page 18). Everyone sees their own; Superadmins also approve and pay. */
export default function ExpenseRequestsPage() {
  const { can } = useViewer();
  const { toast } = useToast();
  const [params, updateParams] = useQueryParams();
  const superadmin = can("superadmin");
  const tab: Tab = superadmin && params.get("tab") === "approvals" ? "approvals" : "mine";
  const openId = params.get("id");
  const [formOpen, setFormOpen] = useState(false);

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

  const [approvalsKey, setApprovalsKey] = useState(0);
  const refreshApprovals = () => {
    setApprovalsKey((n) => n + 1);
    pendingCount.reload();
  };

  return (
    <>
      <PageHeader
        title="Expense requests"
        breadcrumbs={superadmin ? [{ label: "Finance", href: routes.finance }] : undefined}
        description="Claim back money you spent for work. A Superadmin approves it and pays you back."
        actions={
          <Button variant="solid" icon={Plus} onClick={() => setFormOpen(true)}>
            New request
          </Button>
        }
      />
      {superadmin ? (
        <Tabs
          label="Expense requests"
          value={tab}
          onValueChange={(id) => setParams({ tab: id as Tab })}
          items={[
            { id: "mine", label: "My requests", count: mine.status === "ready" ? mine.data.length : undefined },
            {
              id: "approvals",
              label: "Approvals",
              count: pendingCount.status === "ready" && pendingCount.data > 0 ? pendingCount.data : undefined,
              countAlert: true,
              countLabel: pendingCount.status === "ready" ? `${pendingCount.data} pending` : undefined,
            },
          ]}
          className="mb-4"
          panelClassName="flex flex-col gap-4"
        >
          {tab === "mine" ? (
            <MyRequests mine={mine} onOpen={(id) => setParams({ id })} onNew={() => setFormOpen(true)} />
          ) : (
            <Approvals key={approvalsKey} onOpen={(id) => setParams({ id })} onChanged={refreshApprovals} />
          )}
        </Tabs>
      ) : (
        <MyRequests mine={mine} onOpen={(id) => setParams({ id })} onNew={() => setFormOpen(true)} />
      )}

      <RequestFormModal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        onSubmitted={(created) => {
          setFormOpen(false);
          mine.setData((rows) => [created, ...rows]);
          if (superadmin) refreshApprovals();
          toast({ tone: "success", icon: SendHorizontal, title: `${created.reference} sent`, description: `${formatTaka(created.amountPoisha)} for ${created.purpose}. You will be notified when it is decided.` });
        }}
      />
      <RequestSheet
        id={openId}
        onClose={() => setParams({ id: null })}
        onChanged={(updated) => {
          replaceInMine(updated);
          if (superadmin) refreshApprovals();
        }}
        onWithdrawn={(withdrawn) => {
          setParams({ id: null });
          mine.setData((rows) => rows.filter((r) => r.id !== withdrawn.id));
          if (superadmin) refreshApprovals();
          toast({
            tone: "info",
            icon: Undo2,
            title: `${withdrawn.reference} withdrawn`,
            onUndo: () => {
              void api.finance.restoreRequest(withdrawn.id).then(
                (restored) => {
                  mine.setData((rows) => [restored, ...rows].sort((a, b) => b.submittedAt.localeCompare(a.submittedAt)));
                  if (superadmin) refreshApprovals();
                },
                () => toast({ tone: "danger", title: "Could not bring it back", description: "Reload the page and try again." }),
              );
            },
          });
        }}
      />
    </>
  );
}

function MyRequests({
  mine,
  onOpen,
  onNew,
}: {
  mine: ResourceResult<ExpenseRequest[]>;
  onOpen: (id: string) => void;
  onNew: () => void;
}) {
  const columns: TableColumn<ExpenseRequest>[] = [
    { id: "ref", header: "Request", sortValue: (r) => r.reference, cell: (r) => <span className="bb-mono whitespace-nowrap">{r.reference}</span> },
    {
      id: "purpose",
      header: "Purpose",
      sortValue: (r) => r.purpose.toLowerCase(),
      cell: (r) => (
        <span className="flex min-w-[12rem] flex-col">
          <span className="text-text">{r.purpose}</span>
          <span className="bb-muted type-meta">{r.project?.name ?? "No project"}</span>
          {r.status === "rejected" && r.rejectionReason ? <span className="type-meta text-danger">{r.rejectionReason}</span> : null}
        </span>
      ),
    },
    { id: "spent", header: "Spent on", sortValue: (r) => r.expenseDate, cell: (r) => <span className="whitespace-nowrap">{day(r.expenseDate)}</span> },
    { id: "amount", header: "Amount", numeric: true, sortValue: (r) => r.amountPoisha, cell: (r) => formatTaka(r.amountPoisha) },
    { id: "status", header: "Status", sortValue: (r) => r.status, cell: (r) => <StatusCell r={r} /> },
  ];

  return (
    <section aria-label="My requests" className="flex flex-col gap-3">
      {mine.status === "ready" && mine.data.length > 0 ? (
        // Phones: one card per request, so amount and status are visible without scrolling sideways.
        <ul
          className="m-0 flex list-none flex-col gap-3 p-0 sm:hidden"
          aria-label="My expense requests"
          onClickCapture={(event) => {
            const target = event.target as Element;
            const item = target.closest<HTMLElement>("li[data-request-id]");
            if (!target.closest("a") || !item?.dataset.requestId) return;
            event.preventDefault();
            onOpen(item.dataset.requestId);
          }}
        >
          {mine.data.map((r) => (
            <li key={r.id} data-request-id={r.id}>
              <ExpenseRequestCard request={toRequestData(r)} variant="card" href={routes.expenseRequest(r.id)} />
            </li>
          ))}
        </ul>
      ) : null}
      <Table
        className={mine.status === "ready" && mine.data.length > 0 ? "max-sm:hidden" : undefined}
        caption="My expense requests"
        columns={columns}
        rows={mine.status === "ready" ? mine.data : []}
        getRowId={(r) => r.id}
        onRowClick={(r) => onOpen(r.id)}
        status={mine.status === "loading" ? "loading" : mine.status === "error" ? "error" : "ready"}
        error={mine.status === "error" ? <ErrorBlock message={mine.error.message} onRetry={mine.reload} /> : undefined}
        empty={
          <EmptyState
            icon={ReceiptText}
            title="No expense requests yet"
            action={
              <Button icon={Plus} onClick={onNew}>
                New request
              </Button>
            }
          >
            Spent your own money on work? Send a request with the receipt and get it back.
          </EmptyState>
        }
      />
    </section>
  );
}

const STATUS_FILTER: { value: "" | ExpenseRequestStatus; label: string }[] = [
  { value: "", label: "All statuses" },
  { value: "pending", label: "Pending" },
  { value: "approved", label: "Approved, not paid" },
  { value: "rejected", label: "Rejected" },
  { value: "paid", label: "Paid" },
];

function Approvals({ onOpen, onChanged }: { onOpen: (id: string) => void; onChanged: () => void }) {
  const { viewer } = useViewer();
  const { entity } = useEntityFilter();
  const { toast } = useToast();
  const [status, setStatus] = useState<"" | ExpenseRequestStatus>("");
  const [projectId, setProjectId] = useState("");
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [approving, setApproving] = useState(false);
  const all = useResource(() => api.finance.allRequests({ entity }), [entity]);

  const rows = useMemo(() => {
    if (all.status !== "ready") return [];
    return sortForApprovals(all.data.filter((r) => (!status || r.status === status) && (!projectId || r.project?.id === projectId)));
  }, [all.status, all.data, status, projectId]);
  const projects = useMemo(() => {
    if (all.status !== "ready") return [];
    const map = new Map<string, string>();
    for (const r of all.data) if (r.project) map.set(r.project.id, r.project.name);
    return [...map].map(([value, label]) => ({ value, label })).sort((a, b) => a.label.localeCompare(b.label));
  }, [all.status, all.data]);
  const filtered = Boolean(status || projectId);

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
      description: [
        skipped.length ? `${skipped.length} not pending or your own, left as they were.` : "",
        failed.length ? `Could not approve ${failed.join(", ")}. Try them again.` : "",
      ]
        .filter(Boolean)
        .join(" ") || "Mark them paid once the money is sent.",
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
          <RoleName name={r.requester.name} color={r.requester.role.color} />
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
            {[r.project?.name ?? "No project", r.entityId === "lab" ? "Lab" : "Solutions", r.suggestedHead].filter(Boolean).join(" · ")}
          </span>
        </span>
      ),
    },
    { id: "submitted", header: "Submitted", sortValue: (r) => r.submittedAt, firstSortDirection: "descending", cell: (r) => <span className="whitespace-nowrap">{formatShortDate(r.submittedAt)}</span> },
    { id: "amount", header: "Amount", numeric: true, sortValue: (r) => r.amountPoisha, cell: (r) => formatTaka(r.amountPoisha) },
    { id: "status", header: "Status", sortValue: (r) => r.status, cell: (r) => <StatusCell r={r} /> },
  ];

  return (
    <section aria-label="Approvals" className="flex flex-col gap-3">
      <div className="flex flex-wrap items-end gap-3">
        <Select label="Status" className="w-48" value={status} onChange={(e) => setStatus(e.target.value as "" | ExpenseRequestStatus)} options={STATUS_FILTER} />
        <Select label="Project" className="w-48" value={projectId} onChange={(e) => setProjectId(e.target.value)} options={[{ value: "", label: "All projects" }, ...projects]} />
        {filtered ? (
          <Button
            variant="ghost"
            size="sm"
            icon={X}
            onClick={() => {
              setStatus("");
              setProjectId("");
            }}
          >
            Clear filters
          </Button>
        ) : null}
        <span className="bb-muted type-meta ml-auto">Pending first. The entity filter in the toolbar applies.</span>
      </div>
      <Table
        caption="Expense requests to approve"
        columns={columns}
        rows={rows}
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
                <Button
                  icon={X}
                  onClick={() => {
                    setStatus("");
                    setProjectId("");
                  }}
                >
                  Clear filters
                </Button>
              }
            >
              Try another status or project.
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

