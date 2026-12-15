"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { HardDrive, Timer, Archive, ArchiveRestore, CircleAlert, Download, Ellipsis, Eye, FilePlus2, FileText, FolderInput, FolderUp, Lock, Pencil, Plus, RotateCcw, SearchX, Tag, Trash2, X } from "lucide-react";
import { dhakaDayKey, formatDate } from "@big-brain/shared";
import { categoryPath } from "@big-brain/api-client/modules/documents-hub";
import type { DocumentRecord, DocumentRequest, HubItem, HubItemsPage, HubView } from "@big-brain/types";
import {
  Button,
  DOCUMENT_KIND_LOOK,
  EmptyState,
  IconButton,
  LoadMoreBar,
  Menu,
  Modal,
  FilterSheet,
  SearchField,
  Select,
  StatusTag,
  Table,
  TextField,
  useToast,
  type MenuEntry,
  type TableColumn,
} from "@big-brain/ui";
import { api } from "@/shared/api/client";
import { useResource } from "@/shared/data/use-resource";
import { useDownloadFile } from "@/shared/files/use-download-file";
import { useQueryParams } from "@/shared/nav/use-query-params";
import { useViewer } from "@/shared/session/viewer";
import { useEntityFilter } from "@/shell/entity-filter";
import { PageHeader } from "@/shell/page-header";
import { RequireLevel } from "@/shell/states";
import { DocumentStatusTag, STATUS_OPTIONS } from "../components/document-status";
import { DeletionRequestsBanner } from "../components/deletion-controls";
import { RequestsBanner } from "../components/document-requests";
import { ExplorerLayout } from "../components/explorer/explorer-view";
import { LayoutSwitch } from "../components/explorer/layout-switch";
import { HubItemSheet } from "../components/hub-item-sheet";
import { HubRail } from "../components/hub-rail";
import { HubUploadSheet } from "../components/hub-upload-sheet";
import { IssueSheet } from "../components/issue-sheet";
import { StorageBanner, StorageSheet } from "../components/storage-sheet";
import { RevokeDialog } from "../components/revoke-dialog";
import { KIND_FOR_TYPE } from "../lib/documents";
import { useDocumentsLayout } from "../lib/explorer";
import { useDocumentDownload } from "../lib/use-document-download";
import { categoryOptions, entityLabel, expiryState, fileIcon, hubParamsFrom, itemKey, KIND_OPTIONS, parseItemKey, parseTags, SORT_OPTIONS, VIEW_LABEL } from "../lib/hub";

export default function DocumentHubPage() {
  return (
    <RequireLevel level="admin">
      <DocumentHub />
    </RequireLevel>
  );
}

const PAGE = 30;

/** Loads the first page whenever the query changes, and more pages on demand. */
function useHubPages(query: Parameters<typeof api.documents.hubItems>[0], version: number) {
  const [items, setItems] = useState<HubItem[]>([]);
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");
  const [error, setError] = useState<string | null>(null);
  const [next, setNext] = useState<string | null>(null);
  const [total, setTotal] = useState(0);
  const [more, setMore] = useState<{ busy: boolean; error: string | null }>({ busy: false, error: null });
  const key = JSON.stringify(query);
  const run = useRef(0);

  useEffect(() => {
    const id = ++run.current;
    setStatus((s) => (s === "ready" ? s : "loading"));
    api.documents
      .hubItems({ ...query, limit: PAGE })
      .then((page: HubItemsPage) => {
        if (id !== run.current) return;
        setItems(page.items);
        setNext(page.nextCursor);
        setTotal(page.total);
        setStatus("ready");
        setError(null);
      })
      .catch((e: unknown) => {
        if (id !== run.current) return;
        setStatus("error");
        setError(e instanceof Error ? e.message : "The server could not answer.");
      });
    // `key` stands for the query.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, version]);

  const loadMore = useCallback(async () => {
    if (!next || more.busy) return;
    setMore({ busy: true, error: null });
    try {
      const page = await api.documents.hubItems({ ...query, limit: PAGE, cursor: next });
      setItems((rows) => [...rows, ...page.items.filter((i) => !rows.some((r) => r.kind === i.kind && r.id === i.id))]);
      setNext(page.nextCursor);
      setTotal(page.total);
      setMore({ busy: false, error: null });
    } catch (e) {
      setMore({ busy: false, error: e instanceof Error ? e.message : "Could not load more." });
    }
    // `key` stands for the query.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [next, more.busy, key]);

  const replace = (item: HubItem) => setItems((rows) => rows.map((r) => (r.kind === item.kind && r.id === item.id ? item : r)));
  return { items, status, error, hasMore: next !== null, total, loadMore, more, replace };
}

function TitleCell({ item, today }: { item: HubItem; today: string }) {
  const look = item.kind === "issued" && item.typeId ? DOCUMENT_KIND_LOOK[KIND_FOR_TYPE[item.typeId]] : null;
  const Icon = look?.icon ?? fileIcon(item);
  const tone = look?.tone ?? (item.kind === "library" ? "var(--accent)" : "var(--text-muted)");
  const entity = entityLabel(item.entity);
  const expiry = item.archived ? null : expiryState(item.expiresOn, today);
  const badges = (item.kind === "issued" && item.status !== "issued") || item.archived || !!expiry?.tone;
  const sub = [item.referenceNumber ?? (item.kind === "issued" ? "No reference yet" : item.file?.fileName), item.counterparty, entity?.name, formatDate(item.date)].filter(Boolean).join(" · ");
  return (
    <span className="flex w-[280px] min-w-0 max-w-full items-center gap-3 2xl:w-[360px]">
      <span className="bb-icon-tile" style={{ "--tone": tone } as CSSProperties} aria-hidden>
        <Icon className="bb-ico" aria-hidden />
      </span>
      <span className="flex min-w-0 flex-col">
        <span className="inline-flex min-w-0 items-center gap-1.5 type-ui font-medium">
          <span className="truncate">{item.title}</span>
          {item.confidential ? <Lock className="bb-ico shrink-0 text-attention" aria-label="Confidential" /> : null}
        </span>
        <span className={item.referenceNumber ? "bb-mono bb-muted truncate type-meta" : "bb-muted truncate type-meta"}>{sub}</span>
        {badges || item.tags.length ? (
          <span className="mt-1 flex flex-wrap items-center gap-1.5">
            {item.kind === "issued" && item.status && item.status !== "issued" ? <DocumentStatusTag status={item.status} /> : null}
            {item.archived ? (
              <StatusTag tone="neutral" icon={Archive}>
                Archived
              </StatusTag>
            ) : null}
            {expiry?.tone ? (
              <StatusTag tone={expiry.tone === "danger" ? "red" : "amber"} icon={Timer}>
                {expiry.text}
              </StatusTag>
            ) : null}
            {item.tags.length ? <span className="bb-hubrow__tags">{item.tags.slice(0, 3).map((t) => `#${t}`).join(" ")}</span> : null}
          </span>
        ) : null}
      </span>
    </span>
  );
}

function DocumentHub() {
  const { toast } = useToast();
  const { download } = useDownloadFile();
  const pdf = useDocumentDownload();
  const { can } = useViewer();
  const superadmin = can("superadmin");
  const { entity } = useEntityFilter();
  const [params, updateParams] = useQueryParams();
  const [layout, setLayout] = useDocumentsLayout(params, updateParams);
  const filters = hubParamsFrom(params);
  const view = filters.view ?? "all";
  const today = dhakaDayKey(Date.now());

  // Old links (?id=) from the profile and dashboard open an issued letter.
  const legacyId = params.get("id");
  useEffect(() => {
    if (legacyId) updateParams({ id: null, open: `issued:${legacyId}` });
  }, [legacyId, updateParams]);
  const open = parseItemKey(params.get("open"));
  const issue = params.get("issue");
  const uploading = params.get("upload") === "1";

  const [version, setVersion] = useState(0);
  const refresh = () => setVersion((v) => v + 1);
  const categories = useResource(() => api.documents.categories(), [version]);
  const counts = useResource(() => api.documents.hubCounts(entity), [entity, version]);
  const storage = useResource(() => (superadmin ? api.documents.storage() : Promise.resolve(null)), [superadmin, version]);
  // Confidential files waiting for a second Superadmin (the notice links here with ?deletion=<request>).
  const deletions = useResource(() => (superadmin ? api.documents.deletionRequests() : Promise.resolve([])), [superadmin, version]);
  // Letters and certificates people asked for, waiting to be issued or declined.
  const requests = useResource(() => api.documents.requests({ status: "pending" }), [version]);
  // The request being issued, kept while the list reloads after it is issued.
  const [answering, setAnswering] = useState<DocumentRequest | null>(null);
  const deletionParam = params.get("deletion");
  useEffect(() => {
    if (!deletionParam || deletions.status !== "ready") return;
    const request = deletions.data.find((r) => r.id === deletionParam);
    updateParams({ deletion: null, ...(request ? { open: `library:${request.itemId}` } : {}) });
  }, [deletionParam, deletions.status, deletions.data, updateParams]);
  const query = { ...filters, entity };
  const list = useHubPages(query, version);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [revoking, setRevoking] = useState<DocumentRecord | null>(null);
  const [tagging, setTagging] = useState<HubItem[] | null>(null);
  const [searchKey, setSearchKey] = useState(0);
  const cats = categories.data ?? [];

  const set = (patch: Record<string, string | null>) => {
    setSelected(new Set());
    updateParams(patch);
  };
  const filtered = !!(filters.q || filters.categoryId || filters.personId || filters.tag || filters.kind || filters.status || view !== "all");
  const sheetCount = [view !== "all", filters.categoryId, filters.kind, filters.status, filters.tag, filters.sort && filters.sort !== "newest"].filter(Boolean).length;
  const clear = () => {
    set({ view: null, cat: null, person: null, tag: null, kind: null, status: null, q: null });
    setSearchKey((k) => k + 1);
  };

  const [openedTitle, setOpenedTitle] = useState<string | undefined>();
  const titleOf = (item: { title: string; kind: string; person: { name: string } | null }) => `${item.title}${item.person && item.kind !== "library" ? `, ${item.person.name}` : ""}`;
  const openItem = (item: HubItem) => {
    setOpenedTitle(titleOf(item));
    if (item.kind === "issued" && item.status === "draft") updateParams({ issue: item.id });
    else updateParams({ open: itemKey(item) });
  };
  const openedRow = open ? list.items.find((i) => i.kind === open.kind && i.id === open.id) : undefined;

  const bulk = async (input: Omit<Parameters<typeof api.documents.bulkHub>[0], "items">, rows: HubItem[], done: string, clearSel: () => void) => {
    try {
      const result = await api.documents.bulkHub({ ...input, items: rows.map((r) => ({ kind: r.kind, id: r.id })) });
      clearSel();
      refresh();
      toast({
        title: done.replace("{n}", String(result.updated)),
        description: result.skipped ? `${result.skipped} skipped: issued letters cannot be archived, and only a Superadmin can move someone's own file.` : undefined,
      });
    } catch (e) {
      toast({ tone: "danger", title: "That did not work", description: e instanceof Error ? e.message : undefined });
    }
  };

  const discard = async (item: HubItem) => {
    try {
      await api.documents.discardDraft(item.id);
      refresh();
      toast({ title: "Draft discarded", description: item.title, onUndo: () => void api.documents.restoreDraft(item.id).then(refresh) });
    } catch (e) {
      toast({ tone: "danger", title: "Could not discard the draft", description: e instanceof Error ? e.message : undefined });
    }
  };

  const archive = async (item: HubItem) => {
    try {
      await api.documents.updateHubItem(item, { archived: !item.archived });
      refresh();
      toast({
        title: item.archived ? "Restored" : "Archived",
        description: item.archived ? `${item.title} is back in its category.` : `${item.title} is under Archived. Nothing is deleted.`,
        onUndo: () => void api.documents.updateHubItem(item, { archived: item.archived }).then(refresh),
      });
    } catch (e) {
      toast({ tone: "danger", title: "That did not work", description: e instanceof Error ? e.message : undefined });
    }
  };

  // People's files and organisation files save straight to the device (the latest version for organisation files).
  const downloadItem = (item: HubItem) => {
    const file = item.file;
    if (!file) return;
    void download(file.id, file.fileName, () => (item.kind === "upload" ? api.documents.uploadFileUrl(item.id, { download: true }) : api.documents.libraryFileUrl(file.id, { download: true })));
  };

  const menuItems = (item: HubItem): MenuEntry[] => {
    if (item.kind === "issued" && item.status === "draft") {
      return [
        { id: "continue", label: "Continue draft", icon: Pencil, onSelect: () => updateParams({ issue: item.id }) },
        { id: "sep", kind: "separator" },
        { id: "discard", label: "Discard draft", icon: Trash2, danger: true, onSelect: () => void discard(item) },
      ];
    }
    const out: MenuEntry[] = [{ id: "open", label: "Open", icon: Eye, onSelect: () => openItem(item) }];
    if (item.kind === "issued") out.push({ id: "pdf", label: "Download PDF", icon: FileText, onSelect: () => void pdf.download(item.id) });
    else if (item.file) out.push({ id: "download", label: "Download file", icon: Download, onSelect: () => downloadItem(item) });
    if (item.kind !== "issued") out.push({ id: "archive", label: item.archived ? "Restore" : "Archive", icon: item.archived ? ArchiveRestore : Archive, onSelect: () => void archive(item) });
    return out;
  };

  const columns: TableColumn<HubItem>[] = [
    { id: "title", header: "Document", cell: (item) => <TitleCell item={item} today={today} />, sortValue: (item) => item.title },
    { id: "category", header: "Category", cell: (item) => <span className="whitespace-nowrap">{categoryPath(cats, item.categoryId)}</span>, sortValue: (item) => categoryPath(cats, item.categoryId) },
    { id: "person", header: "Person", cell: (item) => (item.person ? <span className="whitespace-nowrap">{item.person.name}</span> : <span className="bb-muted">None</span>), sortValue: (item) => item.person?.name ?? "" },
  ];

  const rowActions = (item: HubItem) => (
    <Menu
      label={`Actions for ${item.title}`}
      align="end"
      items={menuItems(item)}
      trigger={<IconButton label={`More for ${item.title}`} tooltip="More" icon={Ellipsis} size="sm" />}
    />
  );

  const moveItems = (rows: HubItem[], clearSel: () => void): MenuEntry[] =>
    categoryOptions(cats).map((c) => ({
      id: c.value,
      label: c.label,
      onSelect: () => void bulk({ categoryId: c.value }, rows, `{n} moved to ${c.label}`, clearSel),
    }));

  const bulkActions = (rows: HubItem[], clearSel: () => void) => (
    <>
      <Menu label="Move to category" searchPlaceholder="Find a category" items={moveItems(rows, clearSel)} trigger={<Button size="sm" icon={FolderInput}>Move to</Button>} />
      <Button size="sm" icon={Tag} onClick={() => setTagging(rows)}>
        Tags
      </Button>
      {view === "archived" ? (
        <Button size="sm" icon={ArchiveRestore} onClick={() => void bulk({ archived: false }, rows, "{n} restored", clearSel)}>
          Restore
        </Button>
      ) : (
        <Button size="sm" icon={Archive} onClick={() => void bulk({ archived: true }, rows, "{n} archived", clearSel)}>
          Archive
        </Button>
      )}
    </>
  );

  const heading = filters.categoryId
    ? categoryPath(cats, filters.categoryId)
    : filters.personId
      ? (counts.data?.people.find((p) => p.person.id === filters.personId)?.person.name ?? "Person")
      : filters.tag
        ? `#${filters.tag}`
        : VIEW_LABEL[view];

  const tagOptions = [{ value: "", label: "All tags" }, ...(counts.data?.tags ?? []).map((t) => ({ value: t.tag, label: `#${t.tag}` }))];

  return (
    // From 1024px the page fits the window: the rail and the documents card scroll on their own, the page does not.
    <div className="bb-hubpage">
      <PageHeader
        title="Documents"
        description="Every letter, file and organisation document for Company and Lab, filed in one place. Opening someone's document is recorded in the audit log."
        actions={
          <>
            <LayoutSwitch layout={layout} onChange={setLayout} />
            {superadmin ? (
              <Button icon={HardDrive} onClick={() => updateParams({ storage: "1" })}>
                Storage
              </Button>
            ) : null}
            <Button icon={FolderUp} onClick={() => updateParams({ upload: "1" })}>
              Upload
            </Button>
            <Button variant="solid" icon={Plus} onClick={() => updateParams({ issue: "new" })}>
              Issue a document
            </Button>
          </>
        }
      />

      {requests.status === "ready" && requests.data.length > 0 ? (
        <div className="mb-4 shrink-0">
          <RequestsBanner requests={requests.data} onIssue={(r) => {
              setAnswering(r);
              updateParams({ issue: "new" });
            }} onDeclined={refresh} />
        </div>
      ) : null}

      {superadmin && deletions.status === "ready" && deletions.data.length > 0 ? (
        <div className="mb-4 shrink-0">
          <DeletionRequestsBanner
            requests={deletions.data}
            onOpen={(request) => {
              setOpenedTitle(request.itemTitle);
              updateParams({ open: `library:${request.itemId}` });
            }}
          />
        </div>
      ) : null}

      {superadmin && storage.data && storage.data.usedBytes >= storage.data.warnBytes ? (
        <div className="mb-4 shrink-0">
          <StorageBanner usage={storage.data ?? null} onOpen={() => updateParams({ storage: "1" })} />
        </div>
      ) : null}

      {layout === "explorer" ? (
        <div className="bb-hub bb-hub--explorer lg:min-h-0 lg:flex-1">
          <ExplorerLayout params={params} update={updateParams} version={version} onOpenFile={openItem} />
        </div>
      ) : (
      <div className="bb-hub grid grid-cols-1 items-start gap-5 lg:min-h-0 lg:flex-1 lg:grid-rows-[minmax(0,1fr)] lg:items-stretch xl:grid-cols-[224px_minmax(0,1fr)]">
        <div className="hidden xl:block xl:min-h-0">
          <HubRail
            counts={counts.data ?? null}
            categories={cats}
            superadmin={superadmin}
            view={view}
            categoryId={filters.categoryId}
            personId={filters.personId}
            tag={filters.tag}
            onView={(v: HubView) => set({ view: v === "all" ? null : v, cat: null, person: null, tag: null })}
            onCategory={(id) => set({ cat: id })}
            onPerson={(id) => set({ person: id })}
            onTag={(t) => set({ tag: t })}
            onCategoriesChanged={refresh}
          />
        </div>

        <div className="flex min-w-0 flex-col gap-3 lg:min-h-0">
          {/* Tablets: the rail as pickers. Phones: the same pickers inside the Filters sheet. */}
          <div className="hidden grid-cols-2 gap-3 md:grid xl:hidden">
            <Select
              label="View"
              value={view}
              options={(superadmin ? (["all", "drafts", "expiring", "confidential", "archived"] as HubView[]) : (["all", "drafts", "expiring", "archived"] as HubView[])).map((v) => ({ value: v, label: VIEW_LABEL[v] }))}
              onChange={(e) => set({ view: e.target.value === "all" ? null : e.target.value })}
            />
            <Select label="Category" value={filters.categoryId ?? ""} placeholder="All categories" options={categoryOptions(cats)} onChange={(e) => set({ cat: e.target.value || null })} />
          </div>

          <section aria-label="Filters" className="grid grid-cols-2 gap-3 md:grid-cols-[minmax(0,1.6fr)_repeat(3,minmax(0,1fr))] md:items-end">
            <div className="col-span-2 flex items-end gap-2 md:col-span-1 md:block">
              <div className="bb-field min-w-0 flex-1">
                <label className="bb-label" htmlFor="hub-search">
                  Search
                </label>
                <SearchField
                  key={searchKey}
                  id="hub-search"
                  label="Search documents"
                  placeholder="Title, reference, person, counterparty, tag"
                  defaultValue={filters.q ?? ""}
                  onSearch={(q) => set({ q: q || null })}
                  shortcut="/"
                />
              </div>
              <FilterSheet className="md:hidden" activeCount={sheetCount} onClear={clear}>
                <div className="flex flex-col gap-3">
                  <Select
                    label="View"
                    value={view}
                    options={(superadmin ? (["all", "drafts", "expiring", "confidential", "archived"] as HubView[]) : (["all", "drafts", "expiring", "archived"] as HubView[])).map((v) => ({ value: v, label: VIEW_LABEL[v] }))}
                    onChange={(e) => set({ view: e.target.value === "all" ? null : e.target.value })}
                  />
                  <Select label="Category" value={filters.categoryId ?? ""} placeholder="All categories" options={categoryOptions(cats)} onChange={(e) => set({ cat: e.target.value || null })} />
                <Select label="Kind" value={filters.kind ?? ""} placeholder="All kinds" options={KIND_OPTIONS} onChange={(e) => set({ kind: e.target.value || null, status: null })} />
                {filters.kind === "issued" || view === "drafts" ? (
                  <Select label="Status" value={filters.status ?? ""} placeholder="All statuses" options={STATUS_OPTIONS} onChange={(e) => set({ status: e.target.value || null })} />
                ) : (
                  <Select label="Tag" value={filters.tag ?? ""} options={tagOptions} onChange={(e) => set({ tag: e.target.value || null })} />
                )}
                <Select label="Sort" value={filters.sort ?? "newest"} options={SORT_OPTIONS} onChange={(e) => set({ sort: e.target.value === "newest" ? null : e.target.value })} />
                </div>
              </FilterSheet>
            </div>
            <div className="hidden md:contents">
            <Select label="Kind" value={filters.kind ?? ""} placeholder="All kinds" options={KIND_OPTIONS} onChange={(e) => set({ kind: e.target.value || null, status: null })} />
            {filters.kind === "issued" || view === "drafts" ? (
              <Select label="Status" value={filters.status ?? ""} placeholder="All statuses" options={STATUS_OPTIONS} onChange={(e) => set({ status: e.target.value || null })} />
            ) : (
              <Select label="Tag" value={filters.tag ?? ""} options={tagOptions} onChange={(e) => set({ tag: e.target.value || null })} />
            )}
            <Select label="Sort" value={filters.sort ?? "newest"} options={SORT_OPTIONS} onChange={(e) => set({ sort: e.target.value === "newest" ? null : e.target.value })} />
            </div>
          </section>

          {/* Standard puts this head inside the table card (title, titleMeta, titleActions). */}
          <div className="flex min-h-8 flex-wrap items-center justify-between gap-2 standard:hidden">
            <h2 className="bb-section m-0 min-w-0 truncate">{heading}</h2>
            <span className="inline-flex items-center gap-2">
              <span className="bb-muted type-meta" aria-live="polite">
                {list.status === "ready" ? `${list.total} ${list.total === 1 ? "document" : "documents"}` : " "}
              </span>
              {filtered ? (
                <Button variant="ghost" size="sm" icon={X} onClick={clear}>
                  Clear filters
                </Button>
              ) : null}
            </span>
          </div>

          <Table<HubItem>
            caption="Documents"
            title={heading}
            titleMeta={list.status === "ready" ? `${list.total} ${list.total === 1 ? "document" : "documents"}` : undefined}
            titleActions={
              filtered ? (
                <Button variant="ghost" size="sm" icon={X} onClick={clear}>
                  Clear filters
                </Button>
              ) : undefined
            }
            className="bb-hubtable"
            columns={columns}
            rows={list.items}
            getRowId={itemKey}
            getRowLabel={(item) => `Select ${item.title}`}
            status={list.status === "loading" ? "loading" : list.status === "error" ? "error" : "ready"}
            clientSort={false}
            selectable
            selectedIds={selected}
            onSelectionChange={setSelected}
            bulkActions={bulkActions}
            onRowClick={openItem}
            rowActions={rowActions}
            onReachEnd={list.hasMore ? () => void list.loadMore() : undefined}
            meta={`${list.total} ${list.total === 1 ? "document" : "documents"}`}
            footer={
              list.items.length > 0 ? (
                <LoadMoreBar shown={list.items.length} total={list.total} noun="documents" next={Math.min(PAGE, list.total - list.items.length)} hasMore={list.hasMore} onLoadMore={() => void list.loadMore()} busy={list.more.busy} error={list.more.error} />
              ) : undefined
            }
            error={
              <EmptyState
                alert
                icon={CircleAlert}
                title="Could not load documents"
                className="bb-empty--danger"
                action={
                  <Button icon={RotateCcw} onClick={refresh}>
                    Retry
                  </Button>
                }
              >
                {list.error ?? "The server could not answer. Try again in a moment."}
              </EmptyState>
            }
            empty={
              filtered ? (
                <EmptyState icon={SearchX} title={filters.q ? `No documents match "${filters.q}"` : "Nothing here yet"} action={<Button onClick={clear}>Clear filters</Button>}>
                  Try another spelling, or a different category, person or tag.
                </EmptyState>
              ) : (
                <EmptyState
                  icon={FilePlus2}
                  title="No documents yet"
                  action={
                    <Button icon={Plus} onClick={() => updateParams({ issue: "new" })}>
                      Issue a document
                    </Button>
                  }
                >
                  Letters you issue, files people add and organisation documents you upload appear here.
                </EmptyState>
              )
            }
          />
        </div>
      </div>
      )}

      <HubItemSheet
        item={open}
        title={openedRow ? titleOf(openedRow) : openedTitle}
        categories={cats}
        onClose={() => updateParams({ open: null })}
        onChanged={(item) => {
          list.replace(item);
          counts.reload();
          if (layout === "explorer") refresh();
        }}
        onDeleted={refresh}
        onRevoke={(doc) => {
          updateParams({ open: null });
          setRevoking(doc);
        }}
      />

      <IssueSheet
        open={issue !== null}
        draftId={issue && issue !== "new" ? issue : null}
        personId={params.get("for")}
        request={issue === "new" ? answering : null}
        onClose={() => {
          setAnswering(null);
          updateParams({ issue: null, for: null });
        }}
        onChanged={refresh}
        onOpenIssued={(record) => {
          setOpenedTitle(titleOf({ ...record, kind: "issued" }));
          setAnswering(null);
          updateParams({ issue: null, for: null, open: `issued:${record.id}` });
        }}
      />

      <HubUploadSheet
        open={uploading}
        categories={cats}
        categoryId={filters.categoryId}
        personId={filters.personId}
        onClose={() => updateParams({ upload: null })}
        onUploaded={(item) => {
          // In your own explorer a new file lands in the folder you have open.
          const folderId = layout === "explorer" && !params.get("explorer") ? params.get("folder") : null;
          if (folderId) void api.documents.placeInExplorer({ items: [{ kind: item.kind, id: item.id }], folderId }).catch(() => undefined).finally(refresh);
          else refresh();
          updateParams({ upload: null, open: itemKey(item) });
        }}
      />

      <StorageSheet open={superadmin && params.get("storage") === "1"} onClose={() => updateParams({ storage: null })} />

      {revoking && (
        <RevokeDialog
          document={{ ...revoking, personName: revoking.person?.name }}
          onClose={() => setRevoking(null)}
          onRevoked={(doc) => {
            setRevoking(null);
            refresh();
            toast({ title: "Document revoked", description: `${doc.referenceNumber} now shows as revoked on the verify page.` });
          }}
        />
      )}

      {tagging ? <TagModal rows={tagging} onClose={() => setTagging(null)} onDone={(add, remove) => void bulk({ addTags: add, removeTags: remove }, tagging, "Tags changed on {n}", () => setSelected(new Set())).then(() => setTagging(null))} /> : null}
    </div>
  );
}

/** Adds or removes tags on the selected documents. */
function TagModal({ rows, onClose, onDone }: { rows: HubItem[]; onClose: () => void; onDone: (add: string[], remove: string[]) => void }) {
  const [add, setAdd] = useState("");
  const [remove, setRemove] = useState("");
  const existing = useMemo(() => [...new Set(rows.flatMap((r) => r.tags))].sort(), [rows]);
  return (
    <Modal
      open
      onClose={onClose}
      icon={Tag}
      title={`Tags on ${rows.length} ${rows.length === 1 ? "document" : "documents"}`}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="solid" onClick={() => onDone(parseTags(add), parseTags(remove))} disabled={!add.trim() && !remove.trim()}>
            Apply
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        <TextField label="Add tags" value={add} onValueChange={setAdd} hint="Separate with commas, such as grant, 2026." data-autofocus />
        <TextField label="Remove tags" optional value={remove} onValueChange={setRemove} hint={existing.length ? `On these now: ${existing.join(", ")}` : "None of these have tags yet."} />
      </div>
    </Modal>
  );
}
