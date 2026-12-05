"use client";

import { useMemo, useState } from "react";
import { Archive, Building2, CircleAlert, FlaskConical, FolderOpen, Lock, Plus, RotateCcw, SearchX } from "lucide-react";
import { formatDate } from "@big-brain/shared";
import type { LibraryDocumentSummary, LibraryEntityFilter, LibraryListQuery } from "@big-brain/types";
import {
  Button,
  EmptyState,
  LoadingRegion,
  LoadMoreBar,
  SearchField,
  Select,
  SkeletonItem,
  StatusTag,
  Table,
  ToggleChip,
  type TableColumn,
} from "@big-brain/ui";
import { api } from "@/shared/api/client";
import { useResource } from "@/shared/data/use-resource";
import { useQueryParams } from "@/shared/nav/use-query-params";
import { PageHeader } from "@/shell/page-header";
import { NoAccess, PageError } from "@/shell/states";
import { ExpiryTag } from "../components/library-expiry";
import { LibraryAddModal } from "../components/library-add-modal";
import { LibraryDocumentSheet } from "../components/library-document-sheet";
import { entityScopeLabel } from "../lib/library";
import { useLibraryList } from "../lib/use-library-list";

interface Filters {
  q: string;
  category: string;
  entity: LibraryEntityFilter | "";
  project: string;
  expiring: boolean;
  archived: boolean;
}

const NO_FILTERS: Filters = { q: "", category: "", entity: "", project: "", expiring: false, archived: false };

const ENTITY_OPTIONS = [
  { value: "solutions", label: "Company" },
  { value: "lab", label: "Lab" },
  { value: "both", label: "Company and Lab" },
];

function EntityCell({ doc }: { doc: LibraryDocumentSummary }) {
  const Icon = doc.entityScope === "lab" ? FlaskConical : Building2;
  return (
    <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
      <Icon className="bb-ico text-text-muted" aria-hidden />
      {entityScopeLabel(doc.entityScope)}
    </span>
  );
}

function TitleCell({ doc }: { doc: LibraryDocumentSummary }) {
  return (
    <span className="flex min-w-0 flex-col gap-0.5">
      <span className="flex flex-wrap items-center gap-2">
        <span className="type-ui font-medium">{doc.title}</span>
        {doc.confidential ? (
          <StatusTag tone="neutral" icon={Lock} onPanel>
            Confidential
          </StatusTag>
        ) : null}
        {doc.archivedAt ? (
          <StatusTag tone="neutral" icon={Archive} onPanel>
            Archived
          </StatusTag>
        ) : null}
      </span>
      {doc.counterparty ? <span className="bb-muted type-meta">{doc.counterparty}</span> : null}
    </span>
  );
}

/** Document Hub library: contracts, agreements and funding papers. Admin, Superadmin, and Members with a document shared through their project. */
export default function LibraryPage() {
  const access = useResource(() => api.library.access(), []);

  if (access.status === "loading") {
    return (
      <div className="bb-cq bb-docs">
        <PageHeader title="Library" description="Contracts, agreements and funding papers." />
        <LoadingRegion label="Loading the library" className="flex flex-col gap-4 py-2">
          <SkeletonItem />
          <SkeletonItem />
          <SkeletonItem />
        </LoadingRegion>
      </div>
    );
  }
  if (access.status === "error") {
    return (
      <div className="bb-cq bb-docs">
        <PageHeader title="Library" description="Contracts, agreements and funding papers." />
        <PageError error={access.error} onRetry={access.reload} title="Could not open the library" />
      </div>
    );
  }
  if (!access.data.canView) {
    return (
      <div className="bb-cq bb-docs">
        <PageHeader title="Library" description="Contracts, agreements and funding papers." />
        <NoAccess headingLevel={2}>The library shows agreements linked to your projects. None are shared with you yet.</NoAccess>
      </div>
    );
  }
  return <Library canManage={access.data.canManage} />;
}

function Library({ canManage }: { canManage: boolean }) {
  const [filters, setFilters] = useState<Filters>(NO_FILTERS);
  /** Remounts the search field so Clear filters empties it. */
  const [searchKey, setSearchKey] = useState(0);
  // The open sheet is mirrored in ?doc=, so links from emails and notifications open it.
  const [params, setParams] = useQueryParams();
  const [viewing, setViewingState] = useState<LibraryDocumentSummary | null>(null);
  const setViewing = (doc: LibraryDocumentSummary | null) => {
    setViewingState(doc);
    setParams({ doc: doc?.id ?? null });
  };
  const openId = viewing?.id ?? params.get("doc");
  const [adding, setAdding] = useState(false);

  const categories = useResource(() => api.library.categories(), []);
  const projects = useResource(() => api.projects.list(), []);

  const query: LibraryListQuery = {
    q: filters.q || undefined,
    category: filters.category || undefined,
    entity: filters.entity || undefined,
    project: filters.project || undefined,
    expiring: filters.expiring ? 30 : undefined,
    archived: filters.archived ? true : undefined,
  };
  const list = useLibraryList(query);

  const filtered = JSON.stringify(filters) !== JSON.stringify(NO_FILTERS);
  const clearFilters = () => {
    setFilters(NO_FILTERS);
    setSearchKey((k) => k + 1);
  };

  const categoryOptions = (categories.data ?? []).filter((c) => !c.retired || c.id === filters.category).map((c) => ({ value: c.id, label: c.retired ? `${c.name} (retired)` : c.name }));
  const projectOptions = useMemo(
    () => (projects.data ?? []).map((p) => ({ value: p.id, label: p.name })).sort((a, b) => a.label.localeCompare(b.label)),
    [projects.data],
  );

  const columns: TableColumn<LibraryDocumentSummary>[] = [
    { id: "title", header: "Document", cell: (doc) => <TitleCell doc={doc} />, sortValue: (doc) => doc.title.toLowerCase() },
    { id: "category", header: "Category", cell: (doc) => <span className="whitespace-nowrap">{doc.category.name}</span>, sortValue: (doc) => doc.category.name },
    { id: "entity", header: "Entity", cell: (doc) => <EntityCell doc={doc} />, sortValue: (doc) => entityScopeLabel(doc.entityScope) },
    {
      id: "project",
      header: "Project",
      cell: (doc) => (doc.project ? <span className="whitespace-nowrap">{doc.project.name}</span> : <span className="bb-muted">None</span>),
      sortValue: (doc) => doc.project?.name ?? "",
    },
    {
      id: "expiry",
      header: "Expiry",
      cell: (doc) => <ExpiryTag doc={doc} onPanel />,
      // Soonest first; documents without an expiry date go last.
      sortValue: (doc) => doc.daysToExpiry ?? Number.MAX_SAFE_INTEGER,
      firstSortDirection: "ascending",
    },
    {
      id: "updated",
      header: "Updated",
      cell: (doc) => <span className="whitespace-nowrap">{formatDate(doc.updatedAt)}</span>,
      sortValue: (doc) => Date.parse(doc.updatedAt),
      firstSortDirection: "descending",
    },
  ];

  const loadBar =
    list.hasMore || list.moreError ? (
      <LoadMoreBar shown={list.items.length} noun="documents" hasMore={list.hasMore} onLoadMore={() => void list.loadMore()} busy={list.loadingMore} error={list.moreError} />
    ) : null;

  const ready = list.status === "ready";
  const hasRows = ready && list.items.length > 0;

  const empty = filtered ? (
    <EmptyState
      icon={SearchX}
      title={filters.q ? `No documents match "${filters.q}"` : "No documents match these filters"}
      action={<Button onClick={clearFilters}>Clear filters</Button>}
    >
      Try another spelling, or a different category, entity or project.
    </EmptyState>
  ) : (
    <EmptyState
      icon={FolderOpen}
      title="No documents in the library yet"
      action={
        canManage ? (
          <Button icon={Plus} onClick={() => setAdding(true)}>
            Add document
          </Button>
        ) : undefined
      }
    >
      {canManage ? "Contracts, agreements and funding papers you add appear here." : "Documents shared through your projects appear here."}
    </EmptyState>
  );

  const errorState = (
    <EmptyState
      alert
      icon={CircleAlert}
      title="Could not load the library"
      className="bb-empty--danger"
      action={
        <Button icon={RotateCcw} onClick={list.reload}>
          Retry
        </Button>
      }
    >
      {list.error?.code === "forbidden" ? list.error.message : "The server could not answer. Try again in a moment."}
    </EmptyState>
  );

  return (
    <div className="bb-cq bb-docs">
      <PageHeader
        title="Library"
        description="Contracts, agreements and funding papers, with their expiry dates and every version."
        actions={
          canManage ? (
            <Button variant="solid" icon={Plus} onClick={() => setAdding(true)}>
              Add document
            </Button>
          ) : null
        }
      />

      <section aria-label="Filters" className="bb-docs__filters mb-4 flex flex-col gap-3">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-[minmax(0,1.4fr)_repeat(3,minmax(0,1fr))] lg:items-end">
          <div className="bb-field sm:col-span-2 lg:col-span-1">
            <label className="bb-label" htmlFor="library-search">
              Search
            </label>
            <SearchField
              key={searchKey}
              id="library-search"
              label="Search the library"
              placeholder="Title, counterparty, notes or tag"
              onSearch={(q) => setFilters((f) => ({ ...f, q }))}
              shortcut="/"
            />
          </div>
          <Select
            label="Category"
            value={filters.category}
            placeholder="All categories"
            options={categoryOptions}
            onChange={(event) => setFilters((f) => ({ ...f, category: event.target.value }))}
          />
          <Select
            label="Entity"
            value={filters.entity}
            placeholder="All entities"
            options={ENTITY_OPTIONS}
            onChange={(event) => setFilters((f) => ({ ...f, entity: event.target.value as Filters["entity"] }))}
          />
          <Select
            label="Project"
            value={filters.project}
            placeholder="All projects"
            options={projectOptions}
            onChange={(event) => setFilters((f) => ({ ...f, project: event.target.value }))}
          />
        </div>
        <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Quick filters">
          <ToggleChip label="Expiring in 30 days" selected={filters.expiring} onSelectedChange={(expiring) => setFilters((f) => ({ ...f, expiring }))} />
          {canManage ? <ToggleChip label="Archived" selected={filters.archived} onSelectedChange={(archived) => setFilters((f) => ({ ...f, archived }))} /> : null}
          {filtered ? (
            <Button variant="ghost" size="sm" onClick={clearFilters}>
              Clear filters
            </Button>
          ) : null}
        </div>
      </section>

      <p className="bb-muted mb-2 min-h-5 type-meta" aria-live="polite">
        {ready ? `${list.items.length}${list.hasMore ? "+" : ""} ${list.items.length === 1 && !list.hasMore ? "document" : "documents"}` : " "}
      </p>

      {hasRows ? (
        <div className="bb-panel bb-cut bb-docs__cards md:hidden">
          <ul className="m-0 list-none p-0" aria-label="Documents">
            {list.items.map((doc) => (
              <li key={doc.id} className="border-t border-separator first:border-t-0">
                <button
                  type="button"
                  className="flex min-h-11 w-full cursor-pointer flex-col gap-2 rounded-control px-4 py-3 text-left text-text focus-visible:shadow-focus"
                  onClick={() => setViewing(doc)}
                >
                  <TitleCell doc={doc} />
                  <span className="flex flex-wrap items-center gap-x-3 gap-y-1 type-meta">
                    <ExpiryTag doc={doc} onPanel />
                    <span className="bb-muted">{doc.category.name}</span>
                    <EntityCell doc={doc} />
                    {doc.project ? <span className="bb-muted">{doc.project.name}</span> : null}
                  </span>
                </button>
              </li>
            ))}
          </ul>
          {loadBar}
        </div>
      ) : null}

      <div className={hasRows ? "hidden md:block" : undefined}>
        <Table<LibraryDocumentSummary>
          caption="Library documents"
          columns={columns}
          rows={list.items}
          getRowId={(doc) => doc.id}
          status={list.status}
          defaultSort={{ columnId: "updated", direction: "descending" }}
          // The server returns the newest change first and pages by that order, so sorting a page on the client reorders only what is loaded.
          onRowClick={(doc) => setViewing(doc)}
          footer={loadBar}
          error={errorState}
          empty={empty}
        />
      </div>

      <LibraryDocumentSheet
        documentId={openId}
        title={viewing?.title}
        canManage={canManage}
        categories={categories.data ?? []}
        onClose={() => setViewing(null)}
        onChanged={() => list.reload()}
      />

      {adding ? (
        <LibraryAddModal
          categories={categories.data ?? []}
          onClose={() => setAdding(false)}
          onAdded={() => {
            setAdding(false);
            list.reload();
          }}
        />
      ) : null}
    </div>
  );
}
