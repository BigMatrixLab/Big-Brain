"use client";

import { useMemo, useState } from "react";
import { Download, History, SearchX } from "lucide-react";
import type { AuditAction, AuditEntry, AuditQuery, Page } from "@big-brain/types";
import { dhakaDayKey } from "@big-brain/shared";
import { Button, FilterSheet, DateField, EmptyState, SearchField, Select, Table, useToast, LoadMoreBar } from "@big-brain/ui";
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
    if (log.status !== "ready" || !log.data.nextCursor || more.busy) return;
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
  const countText = log.status === "ready" && total > 0 ? `Showing ${shown} of ${total} ${total === 1 ? "entry" : "entries"}${filtered ? " that match" : ""}` : "";

  const filterFields = (
    <>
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
    </>
  );

  return (
    <>
      <PageHeader
        title="Audit log"
        description="Sensitive actions, newest first: who, what, when and from where. Nobody can edit it."
        actions={
          <Button variant="secondary" icon={Download} onClick={() => void onExport()} busy={exporting.busy} busyLabel="Exporting..." disabled={log.status !== "ready" || total === 0}>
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
        <div className="col-span-2 flex items-end gap-2 md:col-span-1 md:block">
          <div className="flex min-w-0 flex-1 flex-col gap-1.5">
            <label htmlFor="audit-search" className="bb-label">
            Search
          </label>
          <SearchField id="audit-search" label="Search the audit log" placeholder="Name, target or IP" defaultValue="" onSearch={setSearch} className="w-full" />
          </div>
          <FilterSheet className="md:hidden" activeCount={[filters.actorId, filters.action, filters.from, filters.to].filter(Boolean).length} onClear={clearFilters}>
            <div className="flex flex-col gap-3">{filterFields}</div>
          </FilterSheet>
        </div>
        <div className="hidden md:contents">{filterFields}</div>
      </div>

      {/* Standard from 768px: the count and Clear filters sit in the table card's head instead. */}
      <div className="mb-2 flex min-h-6 items-center justify-between gap-3 standard:md:hidden">
        <p className="bb-muted type-meta m-0" aria-live="polite">
          {countText}
        </p>
        {filtered ? (
          <Button size="sm" variant="ghost" onClick={clearFilters}>
            Clear filters
          </Button>
        ) : null}
      </div>

      {log.status === "ready" && log.data.items.length > 0 ? <AuditCards entries={log.data.items} countText={countText} className="md:hidden" /> : null}
      <Table
        className={log.status === "ready" && log.data.items.length > 0 ? "max-md:hidden" : undefined}
        caption="Audit log entries"
        title="Entries"
        titleMeta={countText || undefined}
        titleActions={
          filtered ? (
            <Button size="sm" variant="ghost" onClick={clearFilters}>
              Clear filters
            </Button>
          ) : undefined
        }
        columns={columns}
        rows={log.status === "ready" ? log.data.items : []}
        getRowId={(e) => e.id}
        status={log.status}
        loadingRows={10}
        compact
        clientSort={false}
        // The card stops at the window's bottom; reaching the end of the rows loads the next 25.
        fit="viewport"
        onReachEnd={log.status === "ready" && log.data.nextCursor && !more.error ? () => void onLoadMore() : undefined}
        footer={
          log.status === "ready" && log.data.items.length > 0 ? (
            <LoadMoreBar
              shown={shown}
              total={total}
              noun="entries"
              next={Math.min(PAGE_SIZE, total - shown)}
              hasMore={log.data.nextCursor !== null}
              onLoadMore={() => void onLoadMore()}
              busy={more.busy}
              error={more.error?.message}
            />
          ) : undefined
        }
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
    </>
  );
}
