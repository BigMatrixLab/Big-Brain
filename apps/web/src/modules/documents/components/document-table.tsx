"use client";

import { useId, useState, type CSSProperties, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { CircleAlert, CircleX, Download, Ellipsis, Eye, FileText, Pencil, RotateCcw, SearchX, Trash2 } from "lucide-react";
import { formatDate } from "@big-brain/shared";
import type { DocumentHubQuery, DocumentRecord, DocumentStatus } from "@big-brain/types";
import {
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
import { continueDraftRoute, ENTITY_LABEL, KIND_FOR_TYPE, openPrintView } from "../lib/documents";
import { DocumentSheet } from "./document-sheet";
import { DocumentStatusTag, STATUS_OPTIONS } from "./document-status";
import { RevokeDialog } from "./revoke-dialog";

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
        <span className="bb-mono bb-muted type-meta">{doc.referenceNumber ?? "No reference yet"}</span>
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

export interface DocumentTableProps {
  /** Fixed filters: one person's documents, or one type such as payslips. */
  scope: Omit<DocumentHubQuery, "q" | "status">;
  /** Accessible name of the list, such as "Misbah Khan's documents". */
  caption: string;
  /** Shows the Person column (lists that cover more than one person). */
  showPerson?: boolean;
  /** Empty state when nothing is issued yet, with no filter set. */
  emptyTitle: string;
  emptyText: ReactNode;
  emptyAction?: ReactNode;
  /** A document to open in the sheet on arrival (`?doc=` in the address). */
  initialOpenId?: string | null;
}

/**
 * Issued documents, drafts and revoked ones with search, status filter, view, download, revoke and
 * draft actions. Used on a person's Documents tab and in Finance documents. Admin and Superadmin.
 * Opening someone else's document is audited by the API.
 */
export function DocumentTable({ scope, caption, showPerson = false, emptyTitle, emptyText, emptyAction, initialOpenId }: DocumentTableProps) {
  const router = useRouter();
  const { toast } = useToast();
  const searchId = useId();
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState<DocumentStatus | "">("");
  /** Remounts the search field so Clear filters empties it. */
  const [searchKey, setSearchKey] = useState(0);
  const [viewingId, setViewingId] = useState<string | null>(initialOpenId ?? null);
  const [revoking, setRevoking] = useState<DocumentRecord | null>(null);

  const documents = useResource(
    () => api.documents.hub({ ...scope, q: query || undefined, status: status || undefined }),
    [scope.entity, scope.personId, scope.type, query, status],
  );
  const viewing = viewingId ? (documents.data ?? []).find((d) => d.id === viewingId) : undefined;

  const filtered = query !== "" || status !== "";
  const clearFilters = () => {
    setQuery("");
    setStatus("");
    setSearchKey((k) => k + 1);
  };

  const replaceRow = (doc: DocumentRecord) =>
    documents.setData((rows) => rows.map((row) => (row.id === doc.id ? { ...row, ...doc, viewAudited: undefined } : row)));

  const open = (doc: DocumentRecord) => (doc.status === "draft" ? router.push(continueDraftRoute(doc.id)) : setViewingId(doc.id));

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
      { id: "view", label: "View", icon: Eye, onSelect: () => setViewingId(doc.id) },
      { id: "download", label: "Download PDF", icon: Download, onSelect: () => openPrintView(doc.id) },
    ];
    if (doc.status === "issued") {
      items.push({ id: "sep", kind: "separator" }, { id: "revoke", label: "Revoke", icon: CircleX, danger: true, onSelect: () => setRevoking(doc) });
    }
    return items;
  };

  const columns: TableColumn<DocumentRecord>[] = [
    { id: "title", header: "Document", cell: (doc) => <TitleCell doc={doc} />, sortValue: (doc) => doc.title },
    ...(showPerson
      ? [
          {
            id: "person",
            header: "Person",
            cell: (doc: DocumentRecord) => <span className="whitespace-nowrap">{doc.person?.name ?? "Not chosen"}</span>,
            sortValue: (doc: DocumentRecord) => doc.person?.name ?? "",
          },
        ]
      : []),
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

  const count = documents.status === "ready" ? documents.data.length : null;
  const hasRows = documents.status === "ready" && documents.data.length > 0;

  return (
    <div className="flex flex-col gap-3">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)] sm:items-end">
        <div className="bb-field">
          <label className="bb-label" htmlFor={searchId}>
            Search
          </label>
          <SearchField key={searchKey} id={searchId} label="Search documents" placeholder={showPerson ? "Title, reference or person" : "Title or reference"} onSearch={setQuery} />
        </div>
        <Select
          label="Status"
          value={status}
          placeholder="All statuses"
          options={STATUS_OPTIONS}
          onChange={(event) => setStatus(event.target.value as DocumentStatus | "")}
        />
      </div>

      <div className="flex min-h-8 items-center justify-between gap-3">
        <p className="bb-muted m-0 type-meta" aria-live="polite">
          {count === null ? " " : `${count} ${count === 1 ? "document" : "documents"}`}
        </p>
        {filtered && (
          <Button variant="ghost" size="sm" onClick={clearFilters}>
            Clear filters
          </Button>
        )}
      </div>

      {hasRows && (
        <ul className="bb-panel bb-cut m-0 list-none p-0 md:hidden" aria-label={caption}>
          {documents.data.map((doc) => (
            <li key={doc.id} className="flex flex-col gap-2 border-t border-separator px-4 py-3 first:border-t-0">
              <div className="flex items-start justify-between gap-2">
                <button type="button" className="min-w-0 cursor-pointer rounded-control text-left text-text focus-visible:shadow-focus" onClick={() => open(doc)}>
                  <TitleCell doc={doc} />
                </button>
                {rowActions(doc)}
              </div>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 pl-11 type-meta">
                <DocumentStatusTag status={doc.status} onPanel />
                {showPerson ? <span className="bb-muted">{doc.person?.name ?? "Not chosen"}</span> : null}
                <EntityCell doc={doc} />
                <span className="bb-muted">{doc.issuedAt ? formatDate(doc.issuedAt) : "Not issued"}</span>
              </div>
            </li>
          ))}
        </ul>
      )}

      <div className={hasRows ? "hidden md:block" : undefined}>
        <Table<DocumentRecord>
          caption={caption}
          columns={columns}
          rows={documents.data ?? []}
          getRowId={(doc) => doc.id}
          status={documents.status}
          defaultSort={{ columnId: "issued", direction: "descending" }}
          onRowClick={open}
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
                Try another spelling or a different status.
              </EmptyState>
            ) : (
              <EmptyState icon={FileText} title={emptyTitle} action={emptyAction}>
                {emptyText}
              </EmptyState>
            )
          }
        />
      </div>

      <DocumentSheet
        documentId={viewingId}
        title={viewing ? `${viewing.title}${viewing.person ? `, ${viewing.person.name}` : ""}` : undefined}
        onClose={() => setViewingId(null)}
        onRevoke={(doc) => {
          setViewingId(null);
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
