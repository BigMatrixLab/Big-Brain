"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import type { LucideIcon } from "lucide-react";
import {
  AlarmClock,
  Building2,
  Calendar,
  ChevronRight,
  Circle,
  CircleAlert,
  CircleCheck,
  CircleDot,
  Clock,
  Eye,
  FlaskConical,
  MapPin,
  Video,
} from "lucide-react";
import type { DashboardCard, DashboardMeeting, DashboardProjectStatus, EntityId } from "@big-brain/types";
import { timeParts } from "@big-brain/shared";
import { cx, dueStatus, StatusTag, TimeRail, type StatusTone, type TimeRailEvent } from "@big-brain/ui";
import { routes } from "@/shared/nav/routes";
import { ENTITY_NAME, entityNames, groupMeetingsByDay, meetingEnded, meetingTimeRange } from "../lib/dashboard-format";

const ENTITY_ICON: Record<EntityId, LucideIcon> = { solutions: Building2, lab: FlaskConical };

/** Entity badges for Admins and Superadmins: icon and name, never colour alone. */
export function EntityTags({ ids, className }: { ids: readonly EntityId[]; className?: string }) {
  return (
    <span className={cx("inline-flex flex-wrap gap-1", className)}>
      {(["solutions", "lab"] as const)
        .filter((id) => ids.includes(id))
        .map((id) => (
          <StatusTag key={id} tone="neutral" icon={ENTITY_ICON[id]}>
            {ENTITY_NAME[id]}
          </StatusTag>
        ))}
    </span>
  );
}

/** The entity's icon on a meta line; the entity's name sits next to it. */
function EntityIcon({ ids }: { ids: readonly EntityId[] }) {
  const Icon = ids.length === 1 && ids[0] ? ENTITY_ICON[ids[0]] : Building2;
  return <Icon className="bb-ico size-3.5 shrink-0" aria-hidden />;
}

const DUE_LOOK: Record<"upcoming" | "due-soon" | "overdue" | "done", { tone: StatusTone; icon: LucideIcon }> = {
  upcoming: { tone: "neutral", icon: Calendar },
  "due-soon": { tone: "amber", icon: Clock },
  overdue: { tone: "red", icon: AlarmClock },
  done: { tone: "done", icon: CircleCheck },
};

/** Due state as a tag with an icon and words: "Overdue 2 days", "Due today", "Due Mon 23 Nov". */
export function DueTag({ dueAt, now }: { dueAt: string; now?: number }) {
  const due = dueStatus(dueAt, { now });
  const look = DUE_LOOK[due.state];
  const text = due.state === "overdue" || due.text.startsWith("Due") ? due.text : `Due ${due.text}`;
  return (
    <StatusTag tone={look.tone} icon={look.icon} className="shrink-0 whitespace-nowrap">
      {text}
    </StatusTag>
  );
}

/** A card's lane as a tag with a coloured bar, like DueTag. Lanes are named per board, so the look comes from the name. */
function laneLook(name: string): { kind: string; icon: LucideIcon } {
  const n = name.toLowerCase();
  if (/done|complete|shipped|closed/.test(n)) return { kind: "done", icon: CircleCheck };
  if (/block|stuck|hold/.test(n)) return { kind: "blocked", icon: CircleAlert };
  if (/review|qa|test|check/.test(n)) return { kind: "review", icon: Eye };
  if (/progress|doing|working|active/.test(n)) return { kind: "doing", icon: CircleDot };
  return { kind: "todo", icon: Circle };
}

export function LaneTag({ name }: { name: string }) {
  const look = laneLook(name);
  return (
    <StatusTag tone="neutral" icon={look.icon} className={`bb-tag--bar is-${look.kind} shrink-0 whitespace-nowrap`}>
      {name}
    </StatusTag>
  );
}

const PROJECT_LOOK: Record<DashboardProjectStatus, { tone: StatusTone; icon: LucideIcon; word: string }> = {
  on_track: { tone: "done", icon: CircleCheck, word: "On track" },
  at_risk: { tone: "amber", icon: Clock, word: "At risk" },
  behind: { tone: "red", icon: CircleAlert, word: "Behind" },
};

export function ProjectStatusTag({ status }: { status: DashboardProjectStatus }) {
  const look = PROJECT_LOOK[status];
  return (
    <StatusTag tone={look.tone} icon={look.icon} className="whitespace-nowrap">
      {look.word}
    </StatusTag>
  );
}

/** "View all" in a panel header. `label` names where it goes and starts with "View all". */
export function ViewAllLink({ href, label }: { href: string; label: string }) {
  return (
    <Link href={href} className="bb-btn bb-btn--ghost bb-btn--sm" aria-label={label}>
      View all
      <ChevronRight className="bb-ico bb-ico--end" aria-hidden />
    </Link>
  );
}

/** "View all ..." at the foot of a card: a full-width link with an arrow (FUI), a text link in Standard. */
export function ViewAllFoot({ href, children }: { href: string; children: string }) {
  return (
    <Link href={href} className="bb-list__footlink bb-link standard:type-ui">
      {children}
      <ChevronRight className="bb-ico" aria-hidden />
    </Link>
  );
}

/** A whole-row link in a panel list: at least 44px tall, hover tint and focus ring. */
// `bb-listrow` is FUI's list button (a tone bar on the left, a tick at the bottom right);
// Standard keeps the rounded hover row, so its spacing sits behind `standard:`.
const ROW_BASE =
  "bb-listrow flex min-h-11 gap-3 text-text no-underline focus-visible:shadow-focus focus-visible:outline-none standard:rounded-control standard:px-3 standard:py-2.5 standard:hover:bg-surface-raised";
export const ROW_LINK = `${ROW_BASE} items-center`;

/** A card in a list: title, reference, project and lane, with its due state. Opens the card on its board. */
export function CardRow({ card, now, showEntity = false }: { card: DashboardCard; now?: number; showEntity?: boolean }) {
  const state = card.dueAt ? dueStatus(card.dueAt, { now }).state : undefined;
  return (
    <Link
      href={routes.board(card.project.id, card.ref)}
      className={cx(ROW_BASE, state && `is-${state}`, "flex-col items-start gap-1.5 sm:flex-row sm:items-center sm:gap-3")}
    >
      <span className="flex w-full min-w-0 flex-1 flex-col gap-0.5">
        <span className="bb-row__title type-ui truncate"><span className="font-semibold">{card.title}</span></span>
        <span className="bb-row__meta bb-muted type-meta truncate">
          <span className="bb-row__ref bb-mono">{card.ref}</span>
          <span aria-hidden> · </span>
          <span className="bb-sr">, </span>
          {card.project.name}
          <span aria-hidden> · </span>
          <span className="bb-sr">, </span>
          {card.laneName}
        </span>
      </span>
      {showEntity ? <EntityTags ids={[card.project.entityId]} /> : null}
      {card.dueAt ? <DueTag dueAt={card.dueAt} now={now} /> : null}
    </Link>
  );
}

function toRailEvent(meeting: DashboardMeeting): TimeRailEvent {
  return { id: meeting.id, title: meeting.title, start: meeting.start, end: meeting.end, kind: meeting.kind, place: meeting.place };
}

export interface MeetingScheduleProps {
  /** Meetings in time order: today's first, then the next days. */
  meetings: readonly DashboardMeeting[];
  /** Entity badges, for Admins and Superadmins. */
  showEntity?: boolean;
  /** Heading level for the day labels. */
  headingLevel?: 3 | 4;
  now?: number;
}

/** Today's meetings on a TimeRail, then every meeting as a list grouped by day. Rows open the meeting. */
export function MeetingSchedule({ meetings, showEntity = false, headingLevel = 3, now = Date.now() }: MeetingScheduleProps) {
  const router = useRouter();
  const groups = groupMeetingsByDay(meetings, now);
  // Earlier meetings can come first, so find today's group rather than assume it leads.
  const todayIndex = groups.findIndex((g) => g.label === "Today");
  const today = todayIndex >= 0 ? (groups[todayIndex]?.items ?? []) : [];
  const Heading = `h${headingLevel}` as const;

  return (
    <div className="flex min-w-0 flex-col gap-4">
      <div className="min-w-0">
        <Heading className="bb-label m-0 mb-2">Today</Heading>
        <TimeRail
          events={today.map(toRailEvent)}
          label="Meetings today"
          // The whole day, in the person's own time zone; it scrolls sideways and opens at Now.
          startHour={0}
          endHour={24}
          hourStep={1}
          hourWidth={84}
          empty="No meetings today"
          onEventSelect={(event) => router.push(routes.meeting(event.id))}
        />
      </div>
      {groups.map((group, index) => (
        <section key={group.key} aria-label={group.label === "Today" ? "Today's meetings" : `Meetings ${group.label}`} className="min-w-0">
          {/* The rail above is headed "Today"; repeat it only when an earlier day sits in between. */}
          {group.label === "Today" && index === 0 ? null : (
            <Heading className="bb-label bb-row-group m-0 mb-1">
              {group.label}
              <span className="bb-row-group__count standard:hidden" aria-hidden>
                {String(group.items.length).padStart(2, "0")}
              </span>
            </Heading>
          )}
          <ul className="m-0 flex list-none flex-col p-0">
            {group.items.map((meeting) => {
              const ended = meetingEnded(meeting, now);
              const Icon = meeting.kind === "online" ? Video : MapPin;
              return (
                <li key={meeting.id}>
                  <Link href={routes.meeting(meeting.id)} className={cx(ROW_BASE, "bb-listrow--meeting items-start", ended && "is-ended standard:opacity-60")}>
                    <span className="bb-row__time bb-mono w-16 shrink-0 tabular-nums fui:w-[76px] standard:type-meta standard:pt-0.5 standard:text-text-muted">
                      {timeParts(meeting.start).clock}
                      <small> {timeParts(meeting.start).period}</small>
                      <small className="block">{timeParts(meeting.start).zone}</small>
                    </span>
                    <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                      <span className="bb-row__title type-ui truncate"><span className="font-semibold">{meeting.title}</span></span>
                      <span className="bb-row__meta bb-muted type-meta flex min-w-0 items-center gap-1">
                        <Icon className="bb-ico size-3.5 shrink-0" aria-hidden />
                        <span className="truncate">
                          {meetingTimeRange(meeting)}
                          {meeting.place ? `, ${meeting.place}` : ""}
                          {meeting.kind === "online" ? <span className="bb-sr">, online</span> : <span className="bb-sr">, in person</span>}
                          {ended ? ", ended" : ""}
                        </span>
                      </span>
                      {showEntity ? (
                        <span className="bb-muted type-meta flex min-w-0 items-center gap-1">
                          <EntityIcon ids={meeting.entityIds} />
                          <span className="truncate">{entityNames(meeting.entityIds)}</span>
                        </span>
                      ) : null}
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </div>
  );
}
