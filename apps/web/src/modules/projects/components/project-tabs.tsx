"use client";

import Link from "next/link";
import { AlarmClock, Calendar, CircleAlert, Clock, Columns3, Download, FileText, History, MessageSquare, RotateCcw } from "lucide-react";
import type { CardSummary, Project, ProjectFile } from "@big-brain/types";
import { formatDateTime, formatRelative, formatShortDate, formatShortDayKey } from "@big-brain/shared";
import {
  Button,
  EmptyState,
  IconButton,
  LoadingRegion,
  Panel,
  Skeleton,
  StatusTag,
  Table,
  formatFileSize,
  type TableColumn,
} from "@big-brain/ui";
import { api } from "@/shared/api/client";
import { useResource } from "@/shared/data/use-resource";
import { routes } from "@/shared/nav/routes";
import { daysUntil } from "../lib/board";
import { useOpenFile } from "@/shared/files/use-open-file";
import { fileTypeLabel, plural } from "../lib/project";
import { ActivityFeed, ActivitySkeleton } from "./activity-feed";
import { FileIcon, PersonName } from "./bits";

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

// ---------- Board ----------

/** Lanes with their counts and the cards that need attention, with a link to the full board. */
export function BoardSummaryTab({ project }: { project: Project }) {
  const boardId = project.boards[0]?.id;
  const board = useResource(() => (boardId ? api.projects.board(boardId) : Promise.resolve(null)), [boardId]);

  if (board.status === "loading") {
    return (
      <LoadingRegion label="Loading the board" className="flex flex-col gap-4">
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
          {[0, 1, 2, 3, 4].map((i) => (
            <Skeleton key={i} shape="block" height={76} />
          ))}
        </div>
        <Skeleton shape="block" height={180} />
      </LoadingRegion>
    );
  }
  if (board.status === "error") return <TabError title="Could not load the board" message={board.error.message} onRetry={board.reload} />;
  const data = board.data;
  if (!data || data.cards.length === 0) {
    return (
      <EmptyState icon={Columns3} title="No cards yet" panel headingLevel={2} action={<OpenBoardLink project={project} />}>
        {project.permissions.canEdit ? "Open the board and add the first card to a lane." : "Cards added to this project's board appear here."}
      </EmptyState>
    );
  }
  const attention = data.cards
    .filter((c) => c.dueOn && !c.done && daysUntil(c.dueOn) <= 2)
    .sort((a, b) => (a.dueOn ?? "").localeCompare(b.dueOn ?? ""));

  return (
    <div className="flex flex-col gap-6">
      <ul className="m-0 grid list-none grid-cols-2 gap-3 p-0 sm:grid-cols-3 lg:grid-cols-5" aria-label="Lanes">
        {data.lanes.map((lane) => {
          const inLane = data.cards.filter((c) => c.laneId === lane.id);
          const count = inLane.length;
          const overdue = inLane.filter((c) => c.dueOn && daysUntil(c.dueOn) < 0).length;
          const over = lane.wipLimit !== null && count > lane.wipLimit;
          return (
            <li key={lane.id} className="bb-panel bb-cut flex flex-col gap-1 p-3">
              <span className="bb-label">{lane.name}</span>
              <span className="type-figure">
                {count}
                {lane.wipLimit !== null ? <span className="bb-muted text-[14px] font-normal"> / {lane.wipLimit}</span> : null}
              </span>
              {over ? (
                <span className="type-meta text-attention">Over the limit by {count - lane.wipLimit!}</span>
              ) : overdue > 0 && !lane.done ? (
                <span className="type-meta inline-flex items-center gap-1 text-danger">
                  <AlarmClock className="bb-ico" aria-hidden />
                  {overdue} overdue
                </span>
              ) : (
                <span className="type-meta text-text-muted">{lane.done ? "Finished" : "None overdue"}</span>
              )}
            </li>
          );
        })}
      </ul>

      <Panel
        title="Due soon and overdue"
        icon={Clock}
        headingLevel={2}
        bodyClassName="p-0"
      >
        {attention.length === 0 ? (
          <p className="bb-muted m-0 p-4">Nothing is due in the next two days.</p>
        ) : (
          <ul className="m-0 list-none divide-y divide-separator p-0">
            {attention.map((card) => {
              const due = dueWords(card);
              const lane = data.lanes.find((l) => l.id === card.laneId);
              return (
                <li key={card.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2.5">
                  <Link href={routes.board(project.id, card.ref)} className="bb-link min-w-0 flex-1 truncate">
                    <span className="bb-mono text-text-muted">{card.ref}</span> {card.title}
                  </Link>
                  <span className="type-meta text-text-muted">{lane?.name}</span>
                  {due.overdue ? (
                    <StatusTag tone="red" icon={AlarmClock} onPanel>
                      {due.text}
                    </StatusTag>
                  ) : (
                    <StatusTag tone="amber" icon={Clock} onPanel>
                      {due.text}
                    </StatusTag>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </Panel>
    </div>
  );
}

// ---------- Chat ----------

export function ChatTab({ project }: { project: Project }) {
  const { recentMessageCount, lastMessageAt, channelId } = project.chat;
  return (
    <Panel title={`#${project.name.toLowerCase().replace(/\s+/g, "-")}`} icon={MessageSquare} headingLevel={2}>
      <div className="flex flex-col gap-4">
        <p className="m-0">
          Every member of {project.name} is in this channel.{" "}
          {recentMessageCount > 0
            ? `${plural(recentMessageCount, "message")} in the last 7 days.`
            : "No messages in the last 7 days."}
          {lastMessageAt ? (
            <span className="bb-muted">
              {" "}
              Last message <time dateTime={lastMessageAt} title={formatDateTime(lastMessageAt)}>{formatRelative(lastMessageAt).toLowerCase()}</time>.
            </span>
          ) : null}
        </p>
        <span>
          <Link href={routes.chat(channelId)} className="bb-btn">
            <MessageSquare className="bb-ico" aria-hidden />
            Open the channel
          </Link>
        </span>
      </div>
    </Panel>
  );
}

// ---------- Files ----------

export function FilesTab({ project }: { project: Project }) {
  const files = useResource(() => api.projects.files(project.id), [project.id]);
  const { open, opening } = useOpenFile();

  const download = (file: ProjectFile) => {
    const fileId = file.fileId;
    if (fileId) void open(file.id, file.name, () => api.files.url(fileId));
  };

  const columns: TableColumn<ProjectFile>[] = [
    {
      id: "name",
      header: "File",
      sortValue: (f) => f.name.toLowerCase(),
      cell: (f) => (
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
      ),
    },
    {
      id: "card",
      header: "Card",
      sortValue: (f) => f.card.ref,
      cell: (f) => (
        <Link href={routes.board(project.id, f.card.ref)} className="bb-link">
          <span className="bb-mono">{f.card.ref}</span> {f.card.title}
        </Link>
      ),
    },
    { id: "by", header: "Uploaded by", sortValue: (f) => f.uploadedBy.name, cell: (f) => <PersonName person={f.uploadedBy} /> },
    {
      id: "date",
      header: "Date",
      sortValue: (f) => Date.parse(f.uploadedAt),
      cell: (f) => (
        <time dateTime={f.uploadedAt} title={formatDateTime(f.uploadedAt)} className="whitespace-nowrap">
          {formatShortDate(f.uploadedAt)}
        </time>
      ),
    },
  ];

  return (
    <div className="overflow-x-auto">
      <Table
        caption={`Files in ${project.name}`}
        className="min-w-[720px]"
        columns={columns}
        rows={files.status === "ready" ? files.data : []}
        getRowId={(f) => f.id}
        status={files.status}
        defaultSort={{ columnId: "date", direction: "descending" }}
        rowActions={(f) => (
          <IconButton
            label={f.fileId ? `Download ${f.name}` : `${f.name} has no stored file`}
            tooltip={f.fileId ? "Download" : "No stored file"}
            icon={Download}
            size="sm"
            disabled={!f.fileId || opening === f.id}
            onClick={() => download(f)}
          />
        )}
        empty={
          <EmptyState icon={FileText} title="No files yet" headingLevel={2} action={<OpenBoardLink project={project} />}>
            Files attached to cards appear here, newest first.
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
  const when = (m: MeetingLike) => m.startsAt ?? m.startAt ?? "";
  return (
    <Panel title="Meetings" icon={Calendar} headingLevel={2} bodyClassName="p-0">
      <ul className="m-0 list-none divide-y divide-separator p-0">
        {[...list]
          .sort((a, b) => when(a).localeCompare(when(b)))
          .map((m) => (
            <li key={m.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5">
              <Link href={routes.meeting(m.id)} className="bb-link">
                {m.title ?? "Meeting"}
              </Link>
              {when(m) ? (
                <time dateTime={when(m)} className="type-meta text-text-muted">
                  {formatDateTime(when(m))}
                </time>
              ) : null}
            </li>
          ))}
      </ul>
    </Panel>
  );
}

// ---------- Activity ----------

export function ActivityTab({ project }: { project: Project }) {
  const activity = useResource(() => api.projects.activity(project.id), [project.id]);
  if (activity.status === "loading") return <ActivitySkeleton />;
  if (activity.status === "error") return <TabError title="Could not load activity" message={activity.error.message} onRetry={activity.reload} />;
  if (activity.data.length === 0) {
    return (
      <EmptyState icon={History} title="No activity yet" panel headingLevel={2} action={<OpenBoardLink project={project} />}>
        Changes to cards, lanes, members and settings show here, newest first.
      </EmptyState>
    );
  }
  return (
    <section className="bb-panel bb-cut p-4" aria-label="Activity">
      <ActivityFeed events={activity.data} projectId={project.id} />
    </section>
  );
}
