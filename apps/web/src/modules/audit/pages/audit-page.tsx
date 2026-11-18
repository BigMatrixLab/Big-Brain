"use client";

import { useMemo, useState } from "react";
import { ChevronDown, Download, History, SearchX } from "lucide-react";
import type { AuditAction, AuditEntry, AuditQuery, Page } from "@big-brain/types";
import { dhakaDayKey } from "@big-brain/shared";
import { Button, DateField, EmptyState, SearchField, Select, Table, useToast } from "@big-brain/ui";
import { api } from "@/shared/api/client";
import { useAction, useResource } from "@/shared/data/use-resource";
import { PageHeader } from "@/shell/page-header";
import { PageError, RequireLevel } from "@/shell/states";
import { AuditCards, auditColumns } from "../components/audit-parts";
import { auditActionGroups, isAuditAction } from "../lib/audit-actions";
import { auditFileName, downloadCsv } from "../lib/csv-download";

export default function AuditPage() {
  return (
    <RequireLevel level="superadmin">
      <AuditLog />
    </RequireLevel>
  );
}

const PAGE_SIZE = 25;

interface Filters {
  actorId: string;
  action: AuditAction | "";
  from: string;
  to: string;
}

const NO_FILTERS: Filters = { actorId: "", action: "", from: "", to: "" };

function AuditLog() {
  const { toast } = useToast();
  const [search, setSearch] = useState("");
  const [filters, setFilters] = useState<Filters>(NO_FILTERS);
  const today = dhakaDayKey(Date.now());

  const query: AuditQuery = useMemo(
    () => ({
      q: search.trim() || undefined,
      actorId: filters.actorId || undefined,
      action: filters.action || undefined,
      from: filters.from || undefined,
      to: filters.to || undefined,
    }),
    [search, filters],
  );
  const filtered = Object.values(query).some(Boolean);
  const rangeError = filters.from && filters.to && filters.from > filters.to ? "The start date is after the end date. Choose an earlier start." : undefined;

  const log = useResource<Page<AuditEntry>>(
    () => (rangeError ? Promise.resolve({ items: [], nextCursor: null, total: 0 }) : api.audit.list({ ...query, limit: PAGE_SIZE })),
    [JSON.stringify(query), rangeError],
  );
  const people = useResource(() => api.people.list(), []);
  const [loadMore, more] = useAction((cursor: string) => api.audit.list({ ...query, cursor, limit: PAGE_SIZE }));
  const [exportCsv, exporting] = useAction(() => api.audit.export(query));

  const setFilter = <K extends keyof Filters>(key: K, value: Filters[K]) => setFilters((f) => ({ ...f, [key]: value }));
  const clearFilters = () => {
    setFilters(NO_FILTERS);
    setSearch("");
  };

  const onLoadMore = async () => {
    if (log.status !== "ready" || !log.data.nextCursor) return;
    const next = await loadMore(log.data.nextCursor);
    if (next) log.setData((current) => ({ items: [...current.items, ...next.items], nextCursor: next.nextCursor, total: next.total }));
  };

  const onExport = async () => {
    const csv = await exportCsv();
    if (csv === undefined) return;
    downloadCsv(csv, auditFileName(today));
    toast({ title: "Audit log exported", description: filtered ? "Only the entries that match your filters." : "Every entry, as a CSV file." });
    log.reload();
  };

  const columns = useMemo(auditColumns, []);
  const actorOptions = people.status === "ready" ? [...people.data].sort((a, b) => a.name.localeCompare(b.name)).map((p) => ({ value: p.id, label: p.name })) : [];
  const shown = log.status === "ready" ? log.data.items.length : 0;
  const total = log.status === "ready" ? (log.data.total ?? shown) : 0;

  return (
    <>
      <PageHeader
        title="Audit log"
        description="Sensitive actions, newest first: who, what, when and from where. Nobody can edit it."
        actions={
          <Button icon={Download} onClick={() => void onExport()} busy={exporting.busy} busyLabel="Exporting..." disabled={log.status !== "ready" || total === 0}>
            Export CSV
          </Button>
        }
      />
      {exporting.error ? (
        <p role="alert" className="type-ui m-0 mb-3 text-danger">
          Could not export: {exporting.error.message}
        </p>
      ) : null}

      <div role="search" aria-label="Filter the audit log" className="mb-4 grid grid-cols-2 items-start gap-3 lg:grid-cols-[minmax(0,1.6fr)_repeat(4,minmax(0,1fr))]">
        <div className="col-span-2 flex flex-col gap-1.5 lg:col-span-1">
          <label htmlFor="audit-search" className="bb-label">
            Search
          </label>
          <SearchField id="audit-search" label="Search the audit log" placeholder="Name, target or IP" defaultValue="" onSearch={setSearch} className="w-full" />
        </div>
        <Select
          label="Actor"
          value={filters.actorId}
          onChange={(e) => setFilter("actorId", e.currentTarget.value)}
          options={[{ value: "", label: "Anyone" }, ...actorOptions]}
        />
        <Select label="Action" value={filters.action} onChange={(e) => setFilter("action", isAuditAction(e.currentTarget.value) ? e.currentTarget.value : "")}>
          <option value="">Any action</option>
          {auditActionGroups().map((group) => (
            <optgroup key={group.category} label={group.label}>
              {group.actions.map((a) => (
                <option key={a.action} value={a.action}>
                  {a.label}
                </option>
              ))}
            </optgroup>
          ))}
        </Select>
        <DateField label="From" value={filters.from} max={filters.to || today} onValueChange={(v) => setFilter("from", v)} error={rangeError} />
        <DateField label="To" value={filters.to} min={filters.from || undefined} max={today} onValueChange={(v) => setFilter("to", v)} />
      </div>

      <div className="mb-2 flex min-h-6 items-center justify-between gap-3">
        <p className="bb-muted type-meta m-0" aria-live="polite">
          {log.status === "ready" ? (total === 0 ? "" : `Showing ${shown} of ${total} ${total === 1 ? "entry" : "entries"}${filtered ? " that match" : ""}`) : ""}
        </p>
        {filtered ? (
          <Button size="sm" variant="ghost" onClick={clearFilters}>
            Clear filters
          </Button>
        ) : null}
      </div>

      {log.status === "ready" && log.data.items.length > 0 ? <AuditCards entries={log.data.items} className="md:hidden" /> : null}
      <Table
        className={log.status === "ready" && log.data.items.length > 0 ? "max-md:hidden" : undefined}
        caption="Audit log entries"
        columns={columns}
        rows={log.status === "ready" ? log.data.items : []}
        getRowId={(e) => e.id}
        status={log.status}
        loadingRows={10}
        compact
        clientSort={false}
        error={log.status === "error" ? <PageError error={log.error} onRetry={log.reload} title="Could not load the audit log" /> : null}
        empty={
          filtered ? (
            <EmptyState
              icon={SearchX}
              title="No entries match these filters"
              action={
                <Button variant="secondary" onClick={clearFilters}>
                  Clear filters
                </Button>
              }
            >
              Try a wider date range or fewer filters.
            </EmptyState>
          ) : (
            <EmptyState icon={History} title="No audit entries yet">
              Role changes, resets, finance edits and document issues appear here as they happen.
            </EmptyState>
          )
        }
      />

      {log.status === "ready" && log.data.nextCursor ? (
        <div className="mt-4 flex flex-col items-center gap-2">
          <Button variant="secondary" icon={ChevronDown} onClick={() => void onLoadMore()} busy={more.busy} busyLabel="Loading...">
            Load {Math.min(PAGE_SIZE, total - shown)} more
          </Button>
          {more.error ? (
            <p role="alert" className="type-meta m-0 text-danger">
              {more.error.message} Try again.
            </p>
          ) : null}
        </div>
      ) : null}
    </>
  );
}
