"use client";

import { useMemo, useState, type CSSProperties } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { CircleAlert, CircleX, Download, Ellipsis, Eye, FileText, Pencil, Plus, RotateCcw, SearchX, Trash2 } from "lucide-react";
import { formatDate } from "@big-brain/shared";
import type { DocumentRecord, DocumentStatus, DocumentTypeId } from "@big-brain/types";
import {
  CardScroll,
  Button,
  DOCUMENT_KIND_LOOK,
  EmptyState,
  IconButton,
  Menu,
  SearchField,
  Select,
  Table,
  useToast,
  type MenuEntry,
  type TableColumn,
} from "@big-brain/ui";
import { api } from "@/shared/api/client";
import { useResource } from "@/shared/data/use-resource";
import { routes } from "@/shared/nav/routes";
import { useEntityFilter } from "@/shell/entity-filter";
import { PageHeader } from "@/shell/page-header";
import { RequireLevel } from "@/shell/states";
import { DocumentSheet } from "../components/document-sheet";
import { DocumentStatusTag, STATUS_OPTIONS } from "../components/document-status";
import { LibraryLink } from "../components/library-link";
import { RevokeDialog } from "../components/revoke-dialog";
import { continueDraftRoute, ENTITY_LABEL, KIND_FOR_TYPE, openPrintView } from "../lib/documents";

interface Filters {
  q: string;
  type: DocumentTypeId | "";
  personId: string;
  status: DocumentStatus | "";
}

const NO_FILTERS: Filters = { q: "", type: "", personId: "", status: "" };

function TitleCell({ doc }: { doc: DocumentRecord }) {
  const look = DOCUMENT_KIND_LOOK[KIND_FOR_TYPE[doc.typeId]];
  const Icon = look.icon;
  return (
    <span className="flex min-w-0 items-center gap-3">
      <span className="bb-icon-tile" style={{ "--tone": look.tone } as CSSProperties} aria-hidden>
        <Icon className="bb-ico" aria-hidden />
      </span>
      <span className="flex min-w-0 flex-col">
        <span className="type-ui font-medium">{doc.title}</span>
        <span className={`bb-docs__ref bb-mono bb-muted type-meta${doc.referenceNumber ? "" : " is-none"}`}>{doc.referenceNumber ?? "No reference yet"}</span>
      </span>
    </span>
  );
}

function EntityCell({ doc }: { doc: DocumentRecord }) {
  if (!doc.entityId) return <span className="bb-muted">Not chosen</span>;
  const entity = ENTITY_LABEL[doc.entityId];
  const Icon = entity.icon;
  return (
    <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
      <Icon className="bb-ico text-text-muted" aria-hidden />
      {entity.name}
    </span>
  );
}

/** HANDOFF page 21: every document, with filters, revoke and a link to issue. Admin and Superadmin. */
export default function DocumentHubPage() {
  return (
    <RequireLevel level="admin">
      <DocumentHub />
    </RequireLevel>
  );
}

function DocumentHub() {
  const router = useRouter();
  const { toast } = useToast();
  const { entity } = useEntityFilter();
  const [filters, setFilters] = useState<Filters>(NO_FILTERS);
  const [query, setQuery] = useState("");
  /** Remounts the search field so Clear filters empties it. */
  const [searchKey, setSearchKey] = useState(0);
  const [viewing, setViewing] = useState<DocumentRecord | null>(null);
  const [revoking, setRevoking] = useState<DocumentRecord | null>(null);

  const types = useResource(() => api.documents.types(), []);
  const people = useResource(() => api.people.list(), []);
  const documents = useResource(
    () =>
      api.documents.hub({
        entity,
        q: query || undefined,
        type: filters.type || undefined,
        personId: filters.personId || undefined,
        status: filters.status || undefined,
      }),
    [entity, query, filters.type, filters.personId, filters.status],
  );

  const filtered = query !== "" || filters.type !== "" || filters.personId !== "" || filters.status !== "";
  const clearFilters = () => {
    setFilters(NO_FILTERS);
    setQuery("");
    setSearchKey((k) => k + 1);
  };

  const replaceRow = (doc: DocumentRecord) =>
    documents.setData((rows) => rows.map((row) => (row.id === doc.id ? { ...row, ...doc, viewAudited: undefined } : row)));

  const discard = async (doc: DocumentRecord) => {
    try {
      await api.documents.discardDraft(doc.id);
      documents.setData((rows) => rows.filter((row) => row.id !== doc.id));
      toast({
        title: "Draft discarded",
        description: doc.title,
        onUndo: () => {
          void api.documents.restoreDraft(doc.id).then(() => documents.reload());
        },
      });
    } catch (error) {
      toast({ tone: "danger", title: "Could not discard the draft", description: error instanceof Error ? error.message : undefined });
    }
  };

  const menuItems = (doc: DocumentRecord): MenuEntry[] => {
    if (doc.status === "draft") {
      return [
        { id: "continue", label: "Continue draft", icon: Pencil, onSelect: () => router.push(continueDraftRoute(doc.id)) },
        { id: "sep", kind: "separator" },
        { id: "discard", label: "Discard draft", icon: Trash2, danger: true, onSelect: () => void discard(doc) },
      ];
    }
    const items: MenuEntry[] = [
      { id: "view", label: "View", icon: Eye, onSelect: () => setViewing(doc) },
      { id: "download", label: "Download PDF", icon: Download, onSelect: () => openPrintView(doc.id) },
    ];
    if (doc.status === "issued") {
      items.push({ id: "sep", kind: "separator" }, { id: "revoke", label: "Revoke", icon: CircleX, danger: true, onSelect: () => setRevoking(doc) });
    }
    return items;
  };

  const columns: TableColumn<DocumentRecord>[] = [
    { id: "title", header: "Document", cell: (doc) => <TitleCell doc={doc} />, sortValue: (doc) => doc.title },
    {
      id: "person",
      header: "Person",
      cell: (doc) => <span className="whitespace-nowrap">{doc.person?.name ?? "Not chosen"}</span>,
      sortValue: (doc) => doc.person?.name ?? "",
    },
    { id: "entity", header: "Entity", cell: (doc) => <EntityCell doc={doc} />, sortValue: (doc) => doc.entityId ?? "" },
    {
      id: "issued",
      header: "Issued",
      cell: (doc) => <span className="whitespace-nowrap">{doc.issuedAt ? formatDate(doc.issuedAt) : <span className="bb-muted">Not issued</span>}</span>,
      sortValue: (doc) => (doc.issuedAt ? Date.parse(doc.issuedAt) : Date.parse(doc.updatedAt)),
      firstSortDirection: "descending",
    },
    { id: "status", header: "Status", cell: (doc) => <DocumentStatusTag status={doc.status} />, sortValue: (doc) => doc.status },
  ];

  const rowActions = (doc: DocumentRecord) => (
    <span className="flex items-center justify-end gap-1">
      {doc.status !== "draft" && (
        <IconButton label={`Download ${doc.title} for ${doc.person?.name ?? ""}`.trim()} tooltip="Download PDF" icon={Download} size="sm" onClick={() => openPrintView(doc.id)} />
      )}
      <Menu
        label={`Actions for ${doc.title}`}
        align="end"
        items={menuItems(doc)}
        trigger={<IconButton label={`More for ${doc.title}, ${doc.person?.name ?? "draft"}`} tooltip="More" icon={Ellipsis} size="sm" />}
      />
    </span>
  );

  const typeOptions = (types.data ?? []).map((t) => ({ value: t.id, label: t.name }));
  const personOptions = useMemo(
    () => (people.data ?? []).map((p) => ({ value: p.id, label: p.name })).sort((a, b) => a.label.localeCompare(b.label)),
    [people.data],
  );

  const count = documents.status === "ready" ? documents.data.length : null;

  return (
    <div className="bb-cq bb-docs">
      <PageHeader
        title="Document Hub"
        description={
          entity === "all"
            ? "Every document issued by Company and Lab. Opening someone's document is recorded in the audit log."
            : `Every document issued by ${ENTITY_LABEL[entity].name}. Opening someone's document is recorded in the audit log.`
        }
        actions={
          <>
            <LibraryLink />
            <Link href={routes.issueDocument} className="bb-btn bb-btn--solid">
              <Plus className="bb-ico" aria-hidden />
              Issue a document
            </Link>
          </>
        }
      />

      <section aria-label="Filters" className="bb-docs__filters mb-4 grid grid-cols-2 gap-3 lg:grid-cols-[minmax(0,1.4fr)_repeat(3,minmax(0,1fr))] lg:items-end">
        <div className="bb-field col-span-2 lg:col-span-1">
          <label className="bb-label" htmlFor="hub-search">
            Search
          </label>
          <SearchField
            key={searchKey}
            id="hub-search"
            label="Search documents"
            placeholder="Title, reference or person"
            onSearch={setQuery}
            shortcut="/"
          />
        </div>
        <Select
          label="Type"
          value={filters.type}
          placeholder="All types"
          options={typeOptions}
          onChange={(event) => setFilters((f) => ({ ...f, type: event.target.value as Filters["type"] }))}
        />
        <Select
          label="Person"
          value={filters.personId}
          placeholder="Everyone"
          options={personOptions}
          onChange={(event) => setFilters((f) => ({ ...f, personId: event.target.value }))}
        />
        <Select
          label="Status"
          value={filters.status}
          placeholder="All statuses"
          options={STATUS_OPTIONS}
          onChange={(event) => setFilters((f) => ({ ...f, status: event.target.value as Filters["status"] }))}
        />
      </section>

      <div className="mb-2 flex min-h-8 items-center justify-between gap-3">
        <p className="bb-muted m-0 type-meta" aria-live="polite">
          {count === null ? " " : `${count} ${count === 1 ? "document" : "documents"}`}
        </p>
        {filtered && (
          <Button variant="ghost" size="sm" onClick={clearFilters}>
            Clear filters
          </Button>
        )}
      </div>

      {documents.status === "ready" && documents.data.length > 0 && (
        <div className="bb-panel bb-cut bb-docs__cards md:hidden">
        <CardScroll>
        <ul className="m-0 list-none p-0" aria-label="Documents">
          {documents.data.map((doc) => (
            <li key={doc.id} className="flex flex-col gap-2 border-t border-separator px-4 py-3 first:border-t-0">
              <div className="flex items-start justify-between gap-2">
                <button
                  type="button"
                  className="min-w-0 cursor-pointer rounded-control text-left text-text focus-visible:shadow-focus"
                  onClick={() => (doc.status === "draft" ? router.push(continueDraftRoute(doc.id)) : setViewing(doc))}
                >
                  <TitleCell doc={doc} />
                </button>
                {rowActions(doc)}
              </div>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 pl-11 type-meta">
                <DocumentStatusTag status={doc.status} onPanel />
                <span className="bb-muted">{doc.person?.name ?? "Not chosen"}</span>
                <EntityCell doc={doc} />
                <span className="bb-muted">{doc.issuedAt ? formatDate(doc.issuedAt) : "Not issued"}</span>
              </div>
            </li>
          ))}
        </ul>
        </CardScroll>
        </div>
      )}

      <div className={documents.status === "ready" && documents.data.length > 0 ? "hidden md:block" : undefined}>
        <Table<DocumentRecord>
          caption="Documents"
          columns={columns}
          rows={documents.data ?? []}
          getRowId={(doc) => doc.id}
          status={documents.status}
          defaultSort={{ columnId: "issued", direction: "descending" }}
          onRowClick={(doc) => (doc.status === "draft" ? router.push(continueDraftRoute(doc.id)) : setViewing(doc))}
          rowActions={rowActions}
          error={
            <EmptyState
              alert
              icon={CircleAlert}
              title="Could not load documents"
              className="bb-empty--danger"
              action={
                <Button icon={RotateCcw} onClick={documents.reload}>
                  Retry
                </Button>
              }
            >
              {documents.error?.code === "forbidden" ? documents.error.message : "The server could not answer. Try again in a moment."}
            </EmptyState>
          }
          empty={
            filtered ? (
              <EmptyState
                icon={SearchX}
                title={query ? `No documents match "${query}"` : "No documents match these filters"}
                action={<Button onClick={clearFilters}>Clear filters</Button>}
              >
                Try another spelling, or a different type, person or status.
              </EmptyState>
            ) : (
              <EmptyState
                icon={FileText}
                title="No documents yet"
                action={
                  <Link href={routes.issueDocument} className="bb-btn">
                    <Plus className="bb-ico" aria-hidden />
                    Issue a document
                  </Link>
                }
              >
                Letters, certificates and payslips you issue appear here.
              </EmptyState>
            )
          }
        />

      </div>

      <DocumentSheet
        documentId={viewing?.id ?? null}
        title={viewing ? `${viewing.title}${viewing.person ? `, ${viewing.person.name}` : ""}` : undefined}
        onClose={() => setViewing(null)}
        onRevoke={(doc) => {
          setViewing(null);
          setRevoking(doc);
        }}
      />

      {revoking && (
        <RevokeDialog
          document={{ ...revoking, personName: revoking.person?.name }}
          onClose={() => setRevoking(null)}
          onRevoked={(doc) => {
            setRevoking(null);
            replaceRow(doc);
            toast({ title: "Document revoked", description: `${doc.referenceNumber} now shows as revoked on the verify page.` });
          }}
        />
      )}
    </div>
  );
}
