"use client";

import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import {
  AlarmClock,
  Calendar,
  ChevronRight,
  CircleAlert,
  CircleCheck,
  Clock,
  Columns3,
  Download,
  FileText,
  FolderOpen,
  FolderTree,
  Lock,
  MessageSquare,
  RotateCcw,
  ShieldCheck,
  Table2,
  Trash2,
  Users,
} from "lucide-react";
import { useRef, useState, type CSSProperties } from "react";
import type { CardSummary, HubItem, Project, ProjectExplorerEntry, ProjectExplorerView, ProjectFile } from "@big-brain/types";
import { isFinishedLane, formatDateTime, formatRelative, formatShortDate, formatShortDayKey, timeParts } from "@big-brain/shared";
import {
  Alert,
  Button,
  cx,
  EmptyState,
  FileDrop,
  IconButton,
  LoadingRegion,
  Modal,
  Note,
  Panel,
  SegmentedControl,
  Skeleton,
  StatusTag,
  Table,
  formatFileSize,
  useToast,
  type TableColumn,
} from "@big-brain/ui";
import { api } from "@/shared/api/client";
import { useAction, useResource } from "@/shared/data/use-resource";
import { LinkedRepositories } from "@/modules/git-organizer/components/linked-repositories";
import { useUploadQueue } from "./upload-queue";
import { routes } from "@/shared/nav/routes";
import { daysUntil } from "../lib/board";
import { useDownloadFile } from "@/shared/files/use-download-file";
import { fileTypeLabel, plural, PROJECT_ROLE_LABEL, sortMembers } from "../lib/project";
import { LaneTag, ROW_LINK } from "@/modules/dashboards/components/pieces";
import { useStoredValue } from "@/shell/storage";
import { FileIcon, PersonName } from "./bits";
import { ProjectExplorer } from "./files/project-explorer";
import { ActivitySkeleton } from "./activity-feed";
import { TimelineList } from "@/shared/timeline/timeline-list";
import { TeamWeekPanel } from "./hub/team-week-panel";
import { ProjectStats } from "./project-hero";

function TabError({ message, onRetry, title }: { message: string; onRetry: () => void; title: string }) {
  return (
    <EmptyState
      alert
      icon={CircleAlert}
      title={title}
      panel
      headingLevel={2}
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

function OpenBoardLink({ project, variant = "default" }: { project: Project; variant?: "default" | "secondary" }) {
  return (
    <Link href={routes.board(project.id)} className={variant === "default" ? "bb-btn" : "bb-btn bb-btn--secondary"}>
      <Columns3 className="bb-ico" aria-hidden />
      Open board
    </Link>
  );
}

function dueWords(card: CardSummary): { text: string; overdue: boolean } {
  const days = daysUntil(card.dueOn ?? "");
  if (days < 0) return { text: `Overdue ${plural(-days, "day")}`, overdue: true };
  if (days === 0) return { text: "Due today", overdue: false };
  if (days === 1) return { text: "Due tomorrow", overdue: false };
  return { text: `Due ${formatShortDayKey(card.dueOn ?? "")}`, overdue: false };
}

// ---------- Overview ----------

/** The four stat cards, then the cards that need attention and the team. Board is its own page. */
export function OverviewTab({ project }: { project: Project }) {
  const boardId = project.boards[0]?.id;
  const board = useResource(() => (boardId ? api.projects.board(boardId) : Promise.resolve(null)), [boardId]);

  if (board.status === "loading") {
    return (
      <LoadingRegion label="Loading the overview" className="flex flex-col gap-4">
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} shape="block" height={96} />
          ))}
        </div>
        <Skeleton shape="block" height={200} />
      </LoadingRegion>
    );
  }
  if (board.status === "error") return <TabError title="Could not load the board" message={board.error.message} onRetry={board.reload} />;
  const data = board.data;
  if (!data || data.cards.length === 0) {
    return (
      <div className="flex flex-col gap-6">
        <ProjectStats project={project} board={data} />
        <EmptyState icon={Columns3} title="No cards yet" panel headingLevel={2} action={<OpenBoardLink project={project} />}>
          {project.permissions.canEdit ? "Open the board and add the first card to a lane." : "Cards added to this project's board appear here."}
        </EmptyState>
        <TeamWeekPanel project={project} />
        <LinkedRepositories projectId={project.id} />
      </div>
    );
  }

  const total = data.cards.length;
  const doneLanes = new Set(data.lanes.filter(isFinishedLane).map((l) => l.id));
  const isDone = (c: CardSummary) => c.done || doneLanes.has(c.laneId);
  const attention = data.cards
    .filter((c) => c.dueOn && !isDone(c) && daysUntil(c.dueOn) <= 2)
    .sort((a, b) => (a.dueOn ?? "").localeCompare(b.dueOn ?? ""));

  return (
    <div className="flex flex-col gap-6">
      {/* The four stat cards are the Overview's alone; the other tabs start with their own content. */}
      <ProjectStats project={project} board={data} />

      {/* Each card takes the height its content needs; the lanes are in the Open cards chart. */}
      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-3">
        <Panel
          title="Due soon and overdue"
          icon={Clock}
          headingLevel={2}
          meta={attention.length > 0 ? plural(attention.length, "card") : "Next 2 days"}
          className="lg:col-span-2"
          bodyClassName="standard:p-0"
          fit="viewport"
        >
          {attention.length === 0 ? (
            <div className="p-4">
              <Note size="body">Nothing is due in the next two days.</Note>
            </div>
          ) : (
            <ul className="m-0 flex list-none flex-col p-0">
              {attention.map((card) => {
                const due = dueWords(card);
                const lane = data.lanes.find((l) => l.id === card.laneId);
                return (
                  <li key={card.id}>
                    <Link
                      href={routes.board(project.id, card.ref)}
                      className={cx(ROW_LINK, due.overdue ? "is-overdue" : "is-due-soon", "flex-wrap")}
                    >
                      <span className="flex min-w-0 flex-1 basis-40 flex-col gap-0.5">
                        <span className="bb-row__title type-ui truncate">
                          <span className="font-semibold">{card.title}</span>
                        </span>
                        <span className="bb-row__meta bb-muted type-meta truncate">
                          <span className="bb-row__ref bb-mono">{card.ref}</span>
                        </span>
                      </span>
                      {lane ? <LaneTag name={lane.name} /> : null}
                      <StatusTag tone={due.overdue ? "red" : "amber"} icon={due.overdue ? AlarmClock : Clock} onPanel className="shrink-0 whitespace-nowrap">
                        {due.text}
                      </StatusTag>
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
        </Panel>
        <Panel title="Team" icon={Users} headingLevel={2} meta={plural(project.members.length, "member")} bodyClassName="standard:p-1.5" fit="viewport">
          <ul className="m-0 flex list-none flex-col p-0" aria-label="Members">
            {sortMembers(project.members).map((m) => (
              <li key={m.person.id} className={cx(ROW_LINK.replace("no-underline", ""), m.projectRole === "lead" ? "is-due-soon" : m.projectRole === "overseer" ? "is-done" : undefined)}>
                <PersonName person={m.person} />
                <span className="ml-auto shrink-0">
                  {m.projectRole === "member" ? (
                    <span className="bb-muted type-meta">Member</span>
                  ) : (
                    <StatusTag tone="neutral" icon={ShieldCheck} onPanel className={cx("bb-tag--bar", m.projectRole === "lead" ? "is-review" : "is-done")}>
                      {PROJECT_ROLE_LABEL[m.projectRole]}
                    </StatusTag>
                  )}
                </span>
              </li>
            ))}
          </ul>
        </Panel>
      </div>

      <TeamWeekPanel project={project} />
      <LinkedRepositories projectId={project.id} />
    </div>
  );
}

// ---------- Chat ----------

export function ChatTab({ project }: { project: Project }) {
  const { recentMessageCount, lastMessageAt, channelId } = project.chat;
  const channel = `#${project.name.toLowerCase().replace(/\s+/g, "-")}`;
  return (
    <Panel
      title={channel}
      icon={MessageSquare}
      headingLevel={2}
      meta={recentMessageCount > 0 ? `${plural(recentMessageCount, "message")} this week` : "Quiet this week"}
      actions={
        <Link href={routes.chat(channelId)} className="bb-btn bb-btn--ghost bb-btn--sm">
          Open the channel
          <ChevronRight className="bb-ico bb-ico--end" aria-hidden />
        </Link>
      }
    >
      <div className="flex flex-col gap-4">
        <dl className="bb-projcard__figs m-0">
          <div className="bb-projfig">
            <dt>
              <MessageSquare className="bb-ico" aria-hidden />
              <span>
                Messages<span className="bb-sr"> in the last 7 days</span>
              </span>
            </dt>
            <dd>{recentMessageCount}</dd>
          </div>
          <div className="bb-projfig">
            <dt>
              <Clock className="bb-ico" aria-hidden />
              Last message
            </dt>
            <dd className="bb-projfig__text">
              {lastMessageAt ? (
                <time dateTime={lastMessageAt} title={formatDateTime(lastMessageAt)}>
                  {formatRelative(lastMessageAt)}
                </time>
              ) : (
                "None yet"
              )}
            </dd>
          </div>
          <div className="bb-projfig">
            <dt>
              <Users className="bb-ico" aria-hidden />
              In the channel
            </dt>
            <dd>{project.members.length}</dd>
          </div>
        </dl>
        <Note size="body">Every member of {project.name} is in this channel, and new members join it when they are added.</Note>
        <span className="standard:hidden">
          <Link href={routes.chat(channelId)} className="bb-list__footlink bb-link">
            Open {channel}
            <ChevronRight className="bb-ico" aria-hidden />
          </Link>
        </span>
      </div>
    </Panel>
  );
}

// ---------- Files ----------

const MAX_FILE_BYTES = 25 * 1024 * 1024;

/** The Files tab shows the explorer (folders) or the table of every file; the choice is kept in this browser. */
type FilesLayout = "explorer" | "table";
const FILES_LAYOUT_KEY = "bb.projects.files.layout";

/** The cards a file sits on, as links to each card on the board; "Not on a card" when none. */
function FileCards({ project, file }: { project: Project; file: ProjectFile }) {
  if (file.cards.length === 0) return <span className="type-meta text-text-muted">Not on a card</span>;
  return (
    <ul className="m-0 flex list-none flex-col gap-0.5 p-0">
      {file.cards.map((card) => (
        <li key={card.id} className="min-w-0 truncate">
          <Link href={routes.board(project.id, card.ref)} className="bb-link">
            <span className="bb-mono">{card.ref}</span> {card.title}
          </Link>
        </li>
      ))}
    </ul>
  );
}

/** Confirms deleting a project file. It comes off every card it sits on; the cards say so in their history. */
function DeleteFileDialog({ project, file, onClose, onDeleted }: { project: Project; file: ProjectFile; onClose: () => void; onDeleted: () => void }) {
  const [run, { busy, error }] = useAction(async () => {
    await api.projects.deleteFile(project.id, file.id);
    return true as const;
  });
  const on = file.cards.length;
  return (
    <Modal
      open
      onClose={busy ? () => undefined : onClose}
      role="alertdialog"
      icon={Trash2}
      title={`Delete "${file.name}"?`}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={busy}>
            Keep file
          </Button>
          <Button variant="danger" icon={Trash2} busy={busy} busyLabel="Deleting..." onClick={() => void run().then((ok) => ok && onDeleted())}>
            Delete file
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        <p className="m-0">
          {on === 0
            ? "It leaves this project's Files. It is on no card."
            : `It leaves this project's Files and comes off ${on === 1 ? "the card" : `these ${on} cards`} it is attached to:`}
        </p>
        {on > 0 ? (
          <ul className="m-0 flex list-disc flex-col gap-1 pl-5">
            {file.cards.map((card) => (
              <li key={card.id}>
                <span className="bb-mono">{card.ref}</span> {card.title}
              </li>
            ))}
          </ul>
        ) : null}
        {error ? (
          <Alert tone="danger" title="Could not delete the file">
            {error.message}
          </Alert>
        ) : null}
      </div>
    </Modal>
  );
}

/**
 * Every file of the project: uploaded here or on a card, each with the cards it sits on. One file can be on many
 * cards; a card picks it with "Add from project files". People who can edit the project upload here; the uploader, Admins
 * and Superadmins delete.
 */
export function FilesTab({ project }: { project: Project }) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const [layout, setLayout] = useStoredValue<FilesLayout>(FILES_LAYOUT_KEY, (raw) => (raw === "table" ? "table" : "explorer"), "explorer");
  const folderId = layout === "explorer" ? params.get("folder") : null;
  const files = useResource(() => (layout === "table" ? api.projects.files(project.id) : Promise.resolve<ProjectFile[]>([])), [project.id, layout], { keepOnReload: true });
  const documents = useResource(() => (layout === "table" ? api.projects.documents(project.id) : Promise.resolve<HubItem[]>([])), [project.id, layout], { keepOnReload: true });
  const explorer = useResource(() => (layout === "explorer" ? api.projects.explorer(project.id, folderId) : Promise.resolve(null)), [project.id, layout, folderId], { keepOnReload: true });
  // Keep showing the last folder while the next one loads.
  const lastView = useRef<ProjectExplorerView | null>(null);
  if (explorer.status === "ready" && explorer.data) lastView.current = explorer.data;
  const view = explorer.status === "ready" ? explorer.data : explorer.status === "loading" ? lastView.current : null;
  const { download: save, downloading } = useDownloadFile();
  const { toast } = useToast();
  const [deleting, setDeleting] = useState<ProjectFile | null>(null);
  const canUpload = project.permissions.canEdit && project.status !== "archived";
  const here = view?.folderId ? view.folders.find((f) => f.id === view.folderId) : undefined;
  const queue = useUploadQueue(async (file) => {
    const added = await api.projects.addFile(project.id, { name: file.name, sizeBytes: file.size, mimeType: file.type, file }, folderId);
    if (layout === "table") files.setData((list) => [added, ...list.filter((f) => f.id !== added.id)]);
    else explorer.reload();
  });

  const openFolder = (id: string | null) => {
    const next = new URLSearchParams(params.toString());
    if (id) next.set("folder", id);
    else next.delete("folder");
    router.replace(`${pathname}?${next.toString()}`, { scroll: false });
  };
  const switchLayout = (next: FilesLayout) => {
    setLayout(next);
    if (next === "table" && params.get("folder")) openFolder(null);
  };

  const download = (file: ProjectFile) => {
    const fileId = file.fileId;
    if (fileId) void save(file.id, file.name, () => api.files.url(fileId, { download: true }));
  };
  const downloadDocument = (item: HubItem) => {
    const file = item.file;
    if (file) void save(file.id, file.fileName, () => api.documents.libraryFileUrl(file.id, { download: true }));
  };
  const afterDelete = (gone: ProjectFile) => {
    setDeleting(null);
    if (layout === "table") files.setData((list) => list.filter((f) => f.id !== gone.id));
    else explorer.reload();
    toast({ title: `Deleted ${gone.name}` });
  };
  const switcher = (
    <div className="flex flex-wrap items-center justify-end gap-2">
      <SegmentedControl<FilesLayout>
        label="Files layout"
        value={layout}
        onValueChange={switchLayout}
        options={[
          { value: "explorer", label: "Explorer", icon: FolderTree },
          { value: "table", label: "Table", icon: Table2 },
        ]}
      />
    </div>
  );
  const drop = canUpload ? (
    <FileDrop
      title={layout === "explorer" ? `Drop files here to add them to ${here ? `"${here.name}"` : "the project"}` : "Drop files here to add them to the project"}
      multiple
      maxSize={MAX_FILE_BYTES}
      {...queue}
    />
  ) : null;
  const deleteDialog = deleting ? <DeleteFileDialog project={project} file={deleting} onClose={() => setDeleting(null)} onDeleted={() => afterDelete(deleting)} /> : null;

  if (layout === "explorer") {
    return (
      <div className="flex flex-col gap-4">
        {drop}
        {switcher}
        {deleteDialog}
        {view ? (
          <ProjectExplorer
            project={project}
            view={view}
            loading={explorer.status === "loading"}
            canEdit={canUpload}
            refresh={explorer.reload}
            onFolder={openFolder}
            onDownloadFile={download}
            onDeleteFile={setDeleting}
            onDownloadDocument={downloadDocument}
          />
        ) : explorer.status === "error" ? (
          <EmptyState
            alert
            icon={CircleAlert}
            title={folderId ? "Could not open this folder" : "Could not load files"}
            headingLevel={2}
            panel
            className="bb-empty--danger"
            action={
              <>
                {folderId ? (
                  <Button icon={FolderOpen} onClick={() => openFolder(null)}>
                    All files
                  </Button>
                ) : null}
                <Button icon={RotateCcw} onClick={explorer.reload}>
                  Retry
                </Button>
              </>
            }
          >
            {explorer.error.message}
          </EmptyState>
        ) : (
          <div className="bb-panel bb-cut p-4">
            <LoadingRegion label="Loading files" className="flex flex-col gap-3">
              <Skeleton width={220} />
              <Skeleton shape="block" height={220} />
            </LoadingRegion>
          </div>
        )}
      </div>
    );
  }

  // Files first loaded, then the project's documents from the Documents page.
  const rows: ProjectExplorerEntry[] =
    files.status === "ready"
      ? [...files.data.map((file) => ({ kind: "file" as const, id: file.id, file })), ...(documents.data ?? []).map((document) => ({ kind: "document" as const, id: document.id, document }))]
      : [];
  const nameOf = (r: ProjectExplorerEntry) => (r.kind === "file" ? r.file.name : r.document.title);
  const dateOf = (r: ProjectExplorerEntry) => (r.kind === "file" ? r.file.uploadedAt : r.document.date);
  const columns: TableColumn<ProjectExplorerEntry>[] = [
    {
      id: "name",
      header: "File",
      sortValue: (r) => nameOf(r).toLowerCase(),
      cell: (r) => {
        if (r.kind === "document") {
          const d = r.document;
          return (
            <span className="flex min-w-0 items-center gap-3">
              <FileIcon mimeType={d.file?.mimeType ?? ""} name={d.file?.fileName ?? d.title} />
              <span className="flex min-w-0 flex-col">
                {d.file ? (
                  <button type="button" className="truncate rounded-control text-left font-medium text-accent-text hover:underline" onClick={() => downloadDocument(d)}>
                    {d.title}
                  </button>
                ) : (
                  <span className="truncate font-medium">{d.title}</span>
                )}
                <span className="type-meta flex items-center gap-1 text-text-muted">
                  {d.confidential ? <Lock className="bb-ico shrink-0 text-attention" aria-label="Confidential" /> : null}
                  {d.file ? `${fileTypeLabel(d.file.fileName)}, ${formatFileSize(d.file.size)}` : "No file yet"}
                </span>
              </span>
            </span>
          );
        }
        const f = r.file;
        return (
          <span className="flex min-w-0 items-center gap-3">
            <FileIcon mimeType={f.mimeType} name={f.name} />
            <span className="flex min-w-0 flex-col">
              {f.fileId ? (
                <button type="button" className="truncate rounded-control text-left font-medium text-accent-text hover:underline" onClick={() => download(f)}>
                  {f.name}
                </button>
              ) : (
                <span className="truncate font-medium">{f.name}</span>
              )}
              <span className="type-meta text-text-muted">
                {fileTypeLabel(f.name)}, {formatFileSize(f.sizeBytes)}
              </span>
            </span>
          </span>
        );
      },
    },
    {
      id: "cards",
      header: "On cards",
      // Keeps the titles readable on narrow screens; the table scrolls sideways inside the card instead.
      cellClassName: "min-w-[14rem] max-w-[22rem]",
      sortValue: (r) => (r.kind === "file" ? r.file.cards.length : -1),
      cell: (r) => (r.kind === "file" ? <FileCards project={project} file={r.file} /> : <span className="type-meta text-text-muted">From Documents</span>),
    },
    {
      id: "by",
      header: "Uploaded by",
      sortValue: (r) => (r.kind === "file" ? r.file.uploadedBy.name : (r.document.file?.uploadedBy.name ?? "")),
      cell: (r) => (r.kind === "file" ? <PersonName person={r.file.uploadedBy} /> : r.document.file ? <PersonName person={r.document.file.uploadedBy} /> : null),
    },
    {
      id: "date",
      header: "Date",
      sortValue: (r) => Date.parse(dateOf(r)),
      cell: (r) => (
        <time dateTime={dateOf(r)} title={formatDateTime(dateOf(r))} className="whitespace-nowrap">
          {formatShortDate(dateOf(r))}
        </time>
      ),
    },
  ];

  return (
    // No scroller round the card: the table scrolls inside it (sideways on narrow screens, down past the window's bottom).
    <div className="flex flex-col gap-4">
      {drop}
      {switcher}
      {deleteDialog}
      <Table
        caption={`Files in ${project.name}`}
        title="Files"
        titleMeta={files.status === "ready" ? `${rows.length} ${rows.length === 1 ? "file" : "files"}` : undefined}
        fit="viewport"
        columns={columns}
        rows={rows}
        getRowId={(r) => `${r.kind}:${r.id}`}
        status={files.status}
        defaultSort={{ columnId: "date", direction: "descending" }}
        rowActionsAlways
        rowActions={(r) => {
          if (r.kind === "document") {
            const d = r.document;
            return (
              <span className="flex items-center gap-1">
                <IconButton
                  label={d.file ? `Download ${d.title}` : `${d.title} has no file yet`}
                  tooltip={d.file ? "Download" : "No file yet"}
                  icon={Download}
                  size="sm"
                  disabled={!d.file || downloading === d.file.id}
                  onClick={() => downloadDocument(d)}
                />
              </span>
            );
          }
          const f = r.file;
          return (
            <span className="flex items-center gap-1">
              <IconButton
                label={f.fileId ? `Download ${f.name}` : `${f.name} has no stored file`}
                tooltip={f.fileId ? "Download" : "No stored file"}
                icon={Download}
                size="sm"
                disabled={!f.fileId || downloading === f.id}
                onClick={() => download(f)}
              />
              {f.canDelete ? <IconButton label={`Delete ${f.name}`} tooltip="Delete" icon={Trash2} size="sm" onClick={() => setDeleting(f)} /> : null}
            </span>
          );
        }}
        empty={
          <EmptyState icon={FileText} title="No files yet" headingLevel={2} action={<OpenBoardLink project={project} />}>
            {canUpload
              ? "Drop files above, or attach them to cards. Every file of the project shows here, newest first, with its documents from the Documents page."
              : "Files uploaded here or attached to cards appear here, newest first, with the project's documents from the Documents page."}
          </EmptyState>
        }
        error={
          files.status === "error" ? (
            <EmptyState
              alert
              icon={CircleAlert}
              title="Could not load files"
              headingLevel={2}
              className="bb-empty--danger"
              action={
                <Button icon={RotateCcw} onClick={files.reload}>
                  Retry
                </Button>
              }
            >
              {files.error.message}
            </EmptyState>
          ) : undefined
        }
      />
    </div>
  );
}

// ---------- Meetings ----------

interface MeetingLike {
  id: string;
  title?: string;
  /** The meetings API sends `start`; older shapes used `startsAt` or `startAt`. */
  start?: string;
  startsAt?: string;
  startAt?: string;
}

type ListMeetings = (query: { projectId: string }) => Promise<unknown>;

/** The Meetings module builds `api.meetings.list`; until it exists this tab explains where meetings live. */
function meetingsLister(): ListMeetings | null {
  const list = (api.meetings as unknown as { list?: unknown }).list;
  return typeof list === "function" ? (list.bind(api.meetings) as ListMeetings) : null;
}

function asMeetings(value: unknown): MeetingLike[] {
  const items = Array.isArray(value)
    ? value
    : value && typeof value === "object" && Array.isArray((value as { items?: unknown }).items)
      ? (value as { items: unknown[] }).items
      : [];
  return items.filter((m): m is MeetingLike => Boolean(m) && typeof (m as MeetingLike).id === "string");
}

export function MeetingsTab({ project }: { project: Project }) {
  const lister = meetingsLister();
  const meetings = useResource(
    () => (lister ? lister({ projectId: project.id }).then(asMeetings) : Promise.resolve(null)),
    [project.id, Boolean(lister)],
  );

  if (meetings.status === "loading") return <ActivitySkeleton rows={3} label="Loading meetings" />;
  if (meetings.status === "error") return <TabError title="Could not load meetings" message={meetings.error.message} onRetry={meetings.reload} />;
  const list = meetings.data ?? [];
  if (list.length === 0) {
    return (
      <EmptyState
        icon={Calendar}
        title="Meetings for this project appear here"
        panel
        headingLevel={2}
        action={
          <Link href={routes.meetings} className="bb-btn">
            <Calendar className="bb-ico" aria-hidden />
            Go to Meetings
          </Link>
        }
      >
        Leads and the Overseer call meetings; invitees see them here and in Meetings.
      </EmptyState>
    );
  }
  const when = (m: MeetingLike) => m.start ?? m.startsAt ?? m.startAt ?? "";
  const now = Date.now();
  return (
    <Panel title="Meetings" icon={Calendar} headingLevel={2} meta={plural(list.length, "meeting")} bodyClassName="standard:p-1.5" fit="viewport">
      <ul className="m-0 flex list-none flex-col p-0">
        {[...list]
          .sort((a, b) => when(a).localeCompare(when(b)))
          .map((m) => {
            const at = when(m);
            const past = at ? Date.parse(at) < now : false;
            return (
              <li key={m.id}>
                <Link href={routes.meeting(m.id)} className={cx(ROW_LINK, "bb-listrow--meeting", past ? "is-ended standard:opacity-60" : "is-due-soon")}>
                  <span className="bb-row__time bb-mono w-16 shrink-0 tabular-nums fui:w-[76px] standard:type-meta standard:text-text-muted">
                    {at ? (
                      <>
                        {timeParts(at).clock}
                        <small> {timeParts(at).period}</small>
                        <small className="block">{timeParts(at).zone}</small>
                      </>
                    ) : (
                      "-"
                    )}
                  </span>
                  <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                    <span className="bb-row__title type-ui truncate">
                      <span className="font-semibold">{m.title ?? "Meeting"}</span>
                    </span>
                    {at ? (
                      <time dateTime={at} className="bb-row__meta bb-muted type-meta">
                        {formatShortDate(at)}
                        {past ? ", ended" : ""}
                      </time>
                    ) : null}
                  </span>
                </Link>
              </li>
            );
          })}
      </ul>
    </Panel>
  );
}

// ---------- Activity ----------

export function ActivityTab({ project }: { project: Project }) {
  return (
    <TimelineList
      load={(before) => api.timeline.project(project.id, { before })}
      deps={[project.id]}
      emptyHint="Changes to cards, lanes, members and settings show here, newest first."
      emptyAction={<OpenBoardLink project={project} />}
    />
  );
}
