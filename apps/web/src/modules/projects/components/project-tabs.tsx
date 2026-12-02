"use client";

import Link from "next/link";
import { AlarmClock, Calendar, ChevronRight, CircleAlert, CircleCheck, Clock, Columns3, Download, FileText, History, MessageSquare, RotateCcw, ShieldCheck, Users } from "lucide-react";
import type { CSSProperties } from "react";
import type { CardSummary, Project, ProjectFile } from "@big-brain/types";
import { formatDateTime, formatRelative, formatShortDate, formatShortDayKey, formatTime } from "@big-brain/shared";
import {
  Button,
  cx,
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
import { fileTypeLabel, plural, PROJECT_ROLE_LABEL, sortMembers } from "../lib/project";
import { LaneTag, ROW_LINK } from "@/modules/dashboards/components/pieces";
import { ActivityFeed, ActivitySkeleton } from "./activity-feed";
import { FileIcon, PersonName } from "./bits";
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
      </div>
    );
  }

  const total = data.cards.length;
  const doneLanes = new Set(data.lanes.filter((l) => l.done).map((l) => l.id));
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
            <p className="bb-muted m-0 p-4">Nothing is due in the next two days.</p>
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
                      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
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
        <p className="bb-muted m-0">Every member of {project.name} is in this channel, and new members join it when they are added.</p>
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
      // Keeps the title readable on narrow screens; the table scrolls sideways inside the card instead.
      cellClassName: "min-w-[14rem]",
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
    // No scroller round the card: the table scrolls inside it (sideways on narrow screens, down past the window's bottom).
    <div>
      <Table
        caption={`Files in ${project.name}`}
        fit="viewport"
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
                        {formatTime(at).slice(0, -3)}
                        <small> {formatTime(at).slice(-2)}</small>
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
    <Panel title="Activity" icon={History} headingLevel={2} meta={`${plural(activity.data.length, "change")} · Newest first`} fit="viewport">
      <ActivityFeed events={activity.data} projectId={project.id} />
    </Panel>
  );
}
