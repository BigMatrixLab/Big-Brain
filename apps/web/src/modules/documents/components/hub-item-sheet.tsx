"use client";

import { useEffect, useMemo, useState, type ReactNode } from "react";
import {
  Archive,
  ArchiveRestore,
  Building2,
  CalendarClock,
  CalendarPlus,
  Download,
  ExternalLink,
  FileText,
  FolderKanban,
  FolderTree,
  Handshake,
  History,
  Landmark,
  Lock,
  PenLine,
  Save,
  User,
  type LucideIcon,
} from "lucide-react";
import { formatDate, formatDateTime, formatDayKey, dhakaDayKey } from "@big-brain/shared";
import type { DocumentCategory, DocumentRecord, HubEntity, HubFile, HubItem, HubItemKind, HubItemPatch, LibraryItem } from "@big-brain/types";
import { categoryPath } from "@big-brain/api-client/modules/documents-hub";
import type { FileUrlOptions } from "@big-brain/api-client";
import {
  Alert,
  Button,
  Checkbox,
  Chip,
  DateField,
  FileDrop,
  formatFileSize,
  IconButton,
  LoadingRegion,
  Note,
  Select,
  Skeleton,
  SkeletonText,
  StatusTag,
  TextArea,
  TextField,
  useToast,
  type FileDropItem,
} from "@big-brain/ui";
import { api } from "@/shared/api/client";
import { useResource } from "@/shared/data/use-resource";
import { useDownloadFile } from "@/shared/files/use-download-file";
import { useOpenFile } from "@/shared/files/use-open-file";
import { useViewer } from "@/shared/session/viewer";
import { Sheet, SheetActions } from "@/shell/sheet";
import { PageError } from "@/shell/states";
import { categoryOptions, entityLabel, ENTITY_CHOICES, expiryState, KIND_LABEL, parseTags } from "../lib/hub";
import { DeleteButton, DeletionNotice } from "./deletion-controls";
import { DocumentBody } from "./document-sheet";

export interface HubItemSheetProps {
  /** The item to show; closed while null. */
  item: { kind: HubItemKind; id: string } | null;
  /** Title while loading, from the row that opened it. */
  title?: string;
  categories: DocumentCategory[];
  onClose: () => void;
  /** The item changed (filed, archived, a new version): the list refreshes. */
  onChanged: (item: HubItem) => void;
  onRevoke: (doc: DocumentRecord) => void;
  /** An organisation file was deleted (by a Superadmin, or by the second one approving): the list refreshes. */
  onDeleted?: () => void;
}

/** One Hub item in a side sheet: its facts and file (or the letter), and the filing details to edit. */
export function HubItemSheet({ item, title, categories, onClose, onChanged, onRevoke, onDeleted }: HubItemSheetProps) {
  return (
    <Sheet open={item !== null} onClose={onClose} title={title ?? "Document"} className="sm:max-w-[620px]!">
      {item ? <Body key={`${item.kind}:${item.id}`} itemRef={item} categories={categories} onClose={onClose} onChanged={onChanged} onRevoke={onRevoke} onDeleted={onDeleted} /> : null}
    </Sheet>
  );
}

function Body({ itemRef, categories, onClose, onChanged, onRevoke, onDeleted }: Omit<HubItemSheetProps, "item" | "title"> & { itemRef: { kind: HubItemKind; id: string } }) {
  const { can } = useViewer();
  const superadmin = can("superadmin");
  const loaded = useResource(() => api.documents.hubItem(itemRef.kind, itemRef.id), [itemRef.kind, itemRef.id]);

  if (loaded.status === "loading") {
    return (
      <LoadingRegion label="Loading document" className="flex flex-col gap-4 p-4">
        <SkeletonText lines={["60%", "40%"]} />
        <Skeleton shape="block" height={280} />
      </LoadingRegion>
    );
  }
  if (loaded.status === "error") return <PageError error={loaded.error} onRetry={loaded.reload} title="Could not open this document" />;

  const item = loaded.data;
  const update = (next: HubItem | LibraryItem) => {
    loaded.setData(next);
    onChanged(next);
  };
  const filing = <FilingForm item={item} categories={categories} onSaved={(next) => update({ ...item, ...next })} />;

  if (item.kind === "issued") {
    return (
      <DocumentBody id={item.id} onClose={onClose} onRevoke={onRevoke}>
        <Filed item={item} categories={categories} />
        {filing}
        <HistoryList item={item} />
      </DocumentBody>
    );
  }
  return (
    <div className="flex flex-col gap-4 p-4">
      <Facts item={item} categories={categories} />
      {superadmin && item.kind === "library" && item.deletion ? (
        <DeletionNotice
          item={item}
          onSettled={(deleted) => {
            if (deleted) {
              onDeleted?.();
              onClose();
            } else {
              loaded.reload();
              onChanged({ ...item, deletion: null });
            }
          }}
        />
      ) : null}
      {item.file ? <FilePreview key={item.file.id} item={item} file={item.file} /> : null}
      <Files item={item} onChanged={update} />
      {filing}
      <ArchiveButton item={item} onChanged={update}>
        {superadmin && item.kind === "library" ? (
          <DeleteButton
            item={item}
            onRequested={(request) => update({ ...item, deletion: request })}
            onDeleted={() => {
              onDeleted?.();
              onClose();
            }}
          />
        ) : null}
      </ArchiveButton>
      <HistoryList item={item} />
    </div>
  );
}

const PREVIEW_LIMIT = 25 * 1024 * 1024;

/**
 * PDFs and images open inside the sheet. The bytes are fetched once through the signed link and shown
 * from a local object URL, so the preview never depends on the file server's own page. Other types are download only.
 */
function FilePreview({ item, file }: { item: HubItem; file: HubFile }) {
  const isImage = /^image\/(png|jpe?g|webp|gif|avif)$/.test(file.mimeType);
  const isPdf = file.mimeType === "application/pdf";
  const previewable = (isImage || isPdf) && file.size <= PREVIEW_LIMIT;
  const blob = useResource(async () => {
    if (!previewable) return null;
    const url = item.kind === "upload" ? await api.documents.uploadFileUrl(item.id) : await api.documents.libraryFileUrl(file.id);
    const response = await fetch(url);
    if (!response.ok) throw new Error("The file is not in storage yet.");
    const data = await response.blob();
    return URL.createObjectURL(new Blob([data], { type: file.mimeType }));
  }, [file.id, previewable]);
  useEffect(() => () => {
    if (blob.status === "ready" && blob.data) URL.revokeObjectURL(blob.data);
  }, [blob.status, blob.data]);

  if (!previewable) return <Note>No preview for this kind of file. Use Open or Download below.</Note>;
  if (blob.status === "loading") return <Skeleton shape="block" height={isPdf ? 420 : 240} />;
  if (blob.status === "error" || !blob.data) return <Note tone="attention">Preview not available: {blob.status === "error" ? blob.error.message : "no file"} Use Open or Download below.</Note>;
  return (
    <section aria-label={`Preview of ${file.fileName}`} className="bb-hubpreview">
      {isImage ? (
        <img src={blob.data} alt={`Preview of ${file.fileName}`} className="block max-h-[480px] w-full object-contain" />
      ) : (
        <iframe src={blob.data} title={`Preview of ${file.fileName}`} className="block h-[520px] w-full border-0" />
      )}
    </section>
  );
}

/** What happened to the item, newest first: filing changes, views, and for letters drafting, issue and revoke. */
function HistoryList({ item }: { item: HubItem }) {
  const history = useResource(() => api.documents.hubHistory(item.kind, item.id), [item.kind, item.id, item.updatedAt, item.archived]);
  return (
    <section aria-labelledby={`history-${item.id}`} className="flex flex-col gap-2 border-t border-separator pt-4">
      <h3 id={`history-${item.id}`} className="bb-section m-0">
        History
      </h3>
      {history.status === "loading" ? <SkeletonText lines={["70%", "50%"]} /> : null}
      {history.status === "error" ? <Note tone="attention">Could not load the history.</Note> : null}
      {history.status === "ready" && history.data.length === 0 ? <Note>Nothing recorded yet.</Note> : null}
      {history.status === "ready" && history.data.length > 0 ? (
        <ol className="bb-hubhistory bb-sheettimeline m-0 list-none p-0">
          {history.data.map((h) => (
            <li key={h.id}>
              <span className="type-ui">
                {h.actor ? <strong className="font-semibold">{h.actor.name}</strong> : null} {h.actor ? h.text.charAt(0).toLowerCase() + h.text.slice(1) : h.text}
              </span>
              <span className="bb-muted type-meta">{formatDateTime(h.at)}</span>
            </li>
          ))}
        </ol>
      ) : null}
    </section>
  );
}

/** A fact: a row of the icon list, drawn by each theme. */
function Meta({ label, icon: Icon, children }: { label: string; icon?: LucideIcon; children: ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col gap-0.5">
      <dt className="bb-label m-0">
        {Icon ? <Icon className="bb-ico inline-block" aria-hidden /> : null}
        {label}
      </dt>
      <dd className="m-0 min-w-0 break-words type-ui">{children}</dd>
    </div>
  );
}

function Filed({ item, categories }: { item: HubItem; categories: DocumentCategory[] }) {
  return (
    <Note icon={History}>
      Filed under {categoryPath(categories, item.categoryId)}
      {item.tags.length ? ` · ${item.tags.map((t) => `#${t}`).join(" ")}` : ""}
    </Note>
  );
}

function Facts({ item, categories }: { item: HubItem; categories: DocumentCategory[] }) {
  const entity = entityLabel(item.entity);
  const expiry = expiryState(item.expiresOn, dhakaDayKey(Date.now()));
  return (
    <>
      {item.confidential || item.archived ? (
        <div className="flex flex-wrap gap-2">
          {item.confidential ? (
            <StatusTag tone="amber" icon={Lock} onPanel>
              Confidential
            </StatusTag>
          ) : null}
          {item.archived ? (
            <StatusTag tone="neutral" icon={Archive} onPanel>
              Archived
            </StatusTag>
          ) : null}
        </div>
      ) : null}
      {item.confidential ? <Note tone="attention">Only Superadmins can see this file. Opening it is written to the audit log.</Note> : null}
      <dl className="bb-sheetfacts m-0">
        <Meta label="Kind" icon={FileText}>{KIND_LABEL[item.kind]}</Meta>
        <Meta label="Category" icon={FolderTree}>{categoryPath(categories, item.categoryId)}</Meta>
        <Meta label="Entity" icon={Building2}>{entity ? entity.name : "Not set"}</Meta>
        <Meta label={item.kind === "upload" ? "Folder of" : "Person"} icon={User}>{item.person?.name ?? "None"}</Meta>
        {item.kind === "library" ? <Meta label="Counterparty" icon={Handshake}>{item.counterparty ?? "None"}</Meta> : null}
        <Meta label="Project" icon={FolderKanban}>{item.project?.name ?? "None"}</Meta>
        {item.kind === "library" ? <Meta label="Funding call" icon={Landmark}>{item.opportunity?.name ?? "None"}</Meta> : null}
        {item.kind === "library" ? <Meta label="Signed" icon={PenLine}>{item.signedOn ? formatDayKey(item.signedOn) : "Not set"}</Meta> : null}
        <Meta label="Expires" icon={CalendarClock}>
          {item.expiresOn ? (
            <span className={expiry?.tone === "danger" ? "text-danger" : expiry?.tone === "attention" ? "text-attention" : undefined}>
              {formatDayKey(item.expiresOn)}
              {expiry?.text ? ` · ${expiry.text}` : ""}
            </span>
          ) : (
            "No expiry"
          )}
        </Meta>
        <Meta label="Added" icon={CalendarPlus}>{formatDate(item.date)}</Meta>
      </dl>
      {item.tags.length ? (
        <p className="m-0 flex flex-wrap gap-1.5" aria-label="Tags">
          {item.tags.map((t) => (
            <Chip key={t} label={`#${t}`} />
          ))}
        </p>
      ) : null}
      {item.notes ? <p className="bb-sheetnote m-0 whitespace-pre-line type-ui">{item.notes}</p> : null}
    </>
  );
}

function FileRow({ file, item, latest }: { file: HubFile; item: HubItem; latest: boolean }) {
  const { open, opening } = useOpenFile();
  const { download, downloading } = useDownloadFile();
  const url = (options?: FileUrlOptions) => (item.kind === "upload" ? api.documents.uploadFileUrl(item.id, options) : api.documents.libraryFileUrl(file.id, options));
  const busy = opening === file.id || downloading === file.id;
  return (
    <li className="flex min-w-0 items-center gap-3 border-t border-separator py-2 first:border-t-0">
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="type-ui truncate font-medium">{file.fileName}</span>
        <span className="bb-muted type-meta">
          {item.kind === "library" ? `Version ${file.version}${latest ? ", latest" : ""} · ` : ""}
          {formatFileSize(file.size)} · {file.uploadedBy.name}, {formatDate(file.uploadedAt)}
        </span>
      </span>
      <IconButton label={`Open ${file.fileName}`} tooltip="Open" icon={ExternalLink} size="sm" disabled={busy} onClick={() => void open(file.id, file.fileName, () => url())} />
      <IconButton label={`Download ${file.fileName}`} tooltip="Download" icon={Download} size="sm" disabled={busy} onClick={() => void download(file.id, file.fileName, () => url({ download: true }))} />
    </li>
  );
}

function Files({ item, onChanged }: { item: HubItem | LibraryItem; onChanged: (item: LibraryItem) => void }) {
  const { toast } = useToast();
  const [pending, setPending] = useState<FileDropItem[]>([]);
  const files = "files" in item ? item.files : item.file ? [item.file] : [];
  const upload = async (file: File) => {
    const row: FileDropItem = { id: `new-${Date.now().toString(36)}`, name: file.name, size: file.size, type: file.type, status: "uploading", file };
    setPending([row]);
    try {
      const next = await api.documents.addLibraryFile(item.id, { fileName: file.name, size: file.size, mimeType: file.type || "application/octet-stream", file });
      setPending([]);
      onChanged(next);
      toast({ title: "New version added", description: `${file.name} is now the latest. Earlier versions stay below.` });
    } catch (error) {
      setPending([{ ...row, status: "error", retryable: false, error: error instanceof Error ? error.message : "The upload failed." }]);
    }
  };
  return (
    <section aria-label="Files" className="flex flex-col gap-2">
      <h3 className="bb-label m-0">{item.kind === "library" ? "Files and versions" : "File"}</h3>
      {files.length ? (
        <ul className="m-0 list-none p-0">
          {files.map((f, i) => (
            <FileRow key={f.id} file={f} item={item} latest={i === 0} />
          ))}
        </ul>
      ) : (
        <Note>No file yet. Add one below.</Note>
      )}
      {item.kind === "library" && !item.archived ? (
        <FileDrop
          title={files.length ? "Drop a new version" : "Drop the file"}
          accept={[".pdf", ".jpg", ".jpeg", ".png", ".docx", ".xlsx"]}
          acceptLabel="PDF, image, Word or Excel"
          maxSize={25 * 1024 * 1024}
          browseLabel="Browse files"
          files={pending}
          onFiles={(list) => list[0] && void upload(list[0])}
          onCancel={() => setPending([])}
          onRemove={() => setPending([])}
        />
      ) : null}
    </section>
  );
}

function ArchiveButton({ item, onChanged, children }: { item: HubItem; onChanged: (item: HubItem) => void; children?: ReactNode }) {
  const { toast } = useToast();
  const [busy, setBusy] = useState(false);
  const toggle = async () => {
    setBusy(true);
    try {
      const next = await api.documents.updateHubItem(item, { archived: !item.archived });
      onChanged(next);
      toast({
        title: next.archived ? "Archived" : "Restored",
        description: next.archived ? `${item.title} is under Archived. Nothing is deleted.` : `${item.title} is back in its category.`,
        onUndo: () => void api.documents.updateHubItem(item, { archived: item.archived }).then(onChanged),
      });
    } catch (error) {
      toast({ tone: "danger", title: "That did not work", description: error instanceof Error ? error.message : undefined });
    } finally {
      setBusy(false);
    }
  };
  return (
    <SheetActions>
      <div className="flex flex-wrap gap-2 border-t border-separator pt-4">
        <Button variant="secondary" icon={item.archived ? ArchiveRestore : Archive} onClick={() => void toggle()} busy={busy} busyLabel="Saving...">
          {item.archived ? "Restore" : "Archive"}
        </Button>
        {children}
      </div>
    </SheetActions>
  );
}

// ---------- Filing details ----------

interface Draft {
  title: string;
  categoryId: string;
  entity: HubEntity | "";
  personId: string;
  projectId: string;
  opportunityId: string;
  counterparty: string;
  signedOn: string;
  expiresOn: string;
  tags: string;
  notes: string;
  confidential: boolean;
}

function draftOf(item: HubItem): Draft {
  return {
    title: item.title,
    categoryId: item.categoryId,
    entity: item.entity ?? "",
    personId: item.person?.id ?? "",
    projectId: item.project?.id ?? "",
    opportunityId: item.opportunity?.id ?? "",
    counterparty: item.counterparty ?? "",
    signedOn: item.signedOn ?? "",
    expiresOn: item.expiresOn ?? "",
    tags: item.tags.join(", "),
    notes: item.notes ?? "",
    confidential: item.confidential,
  };
}

/** Only what changed, in the API's shape. */
function patchOf(item: HubItem, before: Draft, after: Draft): HubItemPatch {
  const patch: HubItemPatch = {};
  const opt = (v: string) => (v.trim() ? v.trim() : null);
  if (after.title.trim() !== before.title) patch.title = after.title.trim();
  if (after.categoryId !== before.categoryId) patch.categoryId = after.categoryId;
  if (after.entity !== before.entity) patch.entity = after.entity || null;
  if (after.personId !== before.personId) patch.personId = opt(after.personId);
  if (after.projectId !== before.projectId) patch.projectId = opt(after.projectId);
  if (after.opportunityId !== before.opportunityId) patch.opportunityId = opt(after.opportunityId);
  if (after.counterparty.trim() !== before.counterparty) patch.counterparty = opt(after.counterparty);
  if (after.signedOn !== before.signedOn) patch.signedOn = opt(after.signedOn);
  if (after.expiresOn !== before.expiresOn) patch.expiresOn = opt(after.expiresOn);
  if (parseTags(after.tags).join(",") !== item.tags.join(",")) patch.tags = parseTags(after.tags);
  if (after.notes.trim() !== before.notes) patch.notes = opt(after.notes);
  if (after.confidential !== before.confidential) patch.confidential = after.confidential;
  return patch;
}

function FilingForm({ item, categories, onSaved }: { item: HubItem; categories: DocumentCategory[]; onSaved: (item: HubItem) => void }) {
  const { toast } = useToast();
  const { viewer, can } = useViewer();
  const superadmin = can("superadmin");
  const initial = useMemo(() => draftOf(item), [item]);
  const [draft, setDraft] = useState<Draft>(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const projects = useResource(() => api.projects.list(), []);
  const people = useResource(() => (item.kind === "library" ? api.people.list() : Promise.resolve([])), [item.kind]);
  const calls = useResource(() => (item.kind !== "upload" && superadmin ? api.fundTracker.list() : Promise.resolve([])), [item.kind, superadmin]);

  const set = <K extends keyof Draft>(key: K, value: Draft[K]) => {
    setError(null);
    setDraft((d) => ({ ...d, [key]: value }));
  };
  const patch = patchOf(item, initial, draft);
  const changed = Object.keys(patch).length > 0;
  // Renaming or moving someone else's own file is for Superadmins; the owner is told.
  const ownersFile = item.kind === "upload" && item.person?.id !== viewer.id;
  const lockedName = ownersFile && !superadmin;
  const issued = item.kind === "issued";

  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      const next = await api.documents.updateHubItem(item, patch);
      onSaved(next);
      setDraft(draftOf(next));
      toast({ title: "Saved", description: ownersFile && (patch.title || patch.categoryId) ? `${item.person?.name} sees a notice about the change.` : undefined });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not save.");
    } finally {
      setBusy(false);
    }
  };

  const none = { value: "", label: "None" };
  const projectOptions = [none, ...(projects.data ?? []).map((p) => ({ value: p.id, label: p.name })).sort((a, b) => a.label.localeCompare(b.label))];
  const callOptions = [none, ...(calls.data ?? []).map((c) => ({ value: c.id, label: c.title }))];
  if (item.opportunity && !callOptions.some((o) => o.value === item.opportunity!.id)) callOptions.push({ value: item.opportunity.id, label: item.opportunity.name });
  const personOptions = [none, ...(people.data ?? []).map((p) => ({ value: p.id, label: p.name })).sort((a, b) => a.label.localeCompare(b.label))];
  const entityOptions = (item.kind === "upload" ? ENTITY_CHOICES.filter((e) => e.value !== "both") : ENTITY_CHOICES).map((e) => ({ value: e.value, label: e.label }));

  return (
    <section aria-labelledby={`filing-${item.id}`} className="flex flex-col gap-3 border-t border-separator pt-4">
      <h3 id={`filing-${item.id}`} className="bb-section m-0">
        {issued ? "Filing" : "Details"}
      </h3>
      {issued ? <Note>Issued letters are locked. You can still file them: category, tags, project, expiry and notes.</Note> : null}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        {!issued ? (
          <TextField
            label="Title"
            className="sm:col-span-2"
            value={draft.title}
            onValueChange={(v) => set("title", v)}
            disabled={lockedName}
            hint={lockedName ? "Only a Superadmin can rename someone's own file." : ownersFile ? `${item.person?.name} is told when you rename or move it.` : undefined}
          />
        ) : null}
        <Select
          label="Category"
          value={draft.categoryId}
          options={categoryOptions(categories, item.categoryId)}
          onChange={(e) => set("categoryId", e.target.value)}
          disabled={lockedName}
        />
        {!issued ? (
          <Select label="Entity" value={draft.entity} placeholder="Not set" options={entityOptions} onChange={(e) => set("entity", e.target.value as HubEntity | "")} />
        ) : null}
        {item.kind === "library" ? (
          <>
            <TextField label="Counterparty" optional value={draft.counterparty} onValueChange={(v) => set("counterparty", v)} hint="The other organisation, such as Acme Ltd." />
            <Select label="Person" optional searchable searchPlaceholder="Search people" value={draft.personId} options={personOptions} onChange={(e) => set("personId", e.target.value)} />
          </>
        ) : null}
        <Select label="Project" optional searchable searchPlaceholder="Search projects" value={draft.projectId} options={projectOptions} onChange={(e) => set("projectId", e.target.value)} />
        {item.kind !== "upload" && (superadmin || item.opportunity) ? (
          <Select label="Funding call" optional searchable value={draft.opportunityId} options={callOptions} onChange={(e) => set("opportunityId", e.target.value)} disabled={!superadmin} />
        ) : null}
        {item.kind === "library" ? <DateField label="Signed on" optional value={draft.signedOn} onValueChange={(v) => set("signedOn", v)} clearable /> : null}
        <DateField label="Expires on" optional value={draft.expiresOn} onValueChange={(v) => set("expiresOn", v)} clearable hint="Superadmins are reminded 30 and 7 days before." />
        <TextField label="Tags" optional className="sm:col-span-2" value={draft.tags} onValueChange={(v) => set("tags", v)} hint="Separate with commas, such as grant, 2026." />
        <TextArea label="Notes" optional className="sm:col-span-2" value={draft.notes} onValueChange={(v) => set("notes", v)} limit={2000} maxRows={5} />
        {item.kind === "library" && superadmin ? (
          <div className="sm:col-span-2">
            <Checkbox label="Confidential" description="Only Superadmins can see it. Opening it is audited." checked={draft.confidential} onCheckedChange={(v) => set("confidential", v)} />
          </div>
        ) : null}
      </div>
      {error ? (
        <Alert tone="danger" title="Not saved" urgent>
          {error}
        </Alert>
      ) : null}
      <div className="flex flex-wrap gap-2">
        <Button variant="solid" icon={Save} onClick={() => void save()} disabled={!changed} busy={busy} busyLabel="Saving...">
          Save changes
        </Button>
        {changed ? (
          <Button variant="ghost" onClick={() => setDraft(initial)} disabled={busy}>
            Undo changes
          </Button>
        ) : null}
      </div>
    </section>
  );
}
