"use client";

import Link from "next/link";
import { FileText, ListChecks, MapPin, Video } from "lucide-react";
import type { MeetingResponse, MeetingSummary } from "@big-brain/types";
import { formatTime } from "@big-brain/shared";
import { AvatarStack, StatusTag, cx } from "@big-brain/ui";
import { routes } from "@/shared/nav/routes";
import { startsSoonLabel } from "../lib/time";
import { CancelledTag, OrganizerTag, QuickResponse, ResponseTag, TimingTag } from "./response-tag";

export interface MeetingRowProps {
  meeting: MeetingSummary;
  now: number;
  /** Past meetings show notes and action items instead of answers. */
  past?: boolean;
  onRespond?: (meeting: MeetingSummary, response: MeetingResponse) => void;
  responding?: boolean;
}

/** Where it happens: "Online" or the place, with the matching icon. */
export function MeetingPlace({ meeting, className }: { meeting: Pick<MeetingSummary, "kind" | "place">; className?: string }) {
  const online = meeting.kind === "online";
  const Icon = online ? Video : MapPin;
  return (
    <span className={cx("inline-flex min-w-0 items-center gap-1", className)}>
      <Icon className="bb-ico shrink-0" aria-hidden />
      <span className="truncate">{online ? "Online" : meeting.place}</span>
    </span>
  );
}

/** One meeting in the Upcoming or Past list. The title links to the meeting. */
export function MeetingRow({ meeting, now, past = false, onRespond, responding }: MeetingRowProps) {
  const cancelled = meeting.status === "cancelled";
  const canAnswer = !past && !cancelled && meeting.isInvited && !meeting.isOrganizer && Date.parse(meeting.end) > now;
  const joinable = !past && !cancelled && meeting.kind === "online" && meeting.link && startsSoonLabel(meeting.start, meeting.end, now) !== null;
  const people = [meeting.organizer, ...meeting.invitees.map((i) => i.person)].map((p) => ({ id: p.id, name: p.name, color: p.role.color, src: p.avatarUrl }));

  return (
    <li className="flex flex-col gap-3 border-t border-separator px-4 py-3.5 first:border-t-0 md:flex-row md:items-center md:gap-4">
      <div className="flex min-w-0 flex-1 gap-4">
        <p className={cx("bb-mono m-0 w-[52px] shrink-0 pt-px text-text", cancelled && "text-text-muted line-through")}>
          <span className="block type-ui font-semibold">{formatTime(meeting.start)}</span>
          <span className="block type-meta text-text-muted">{formatTime(meeting.end)}</span>
          <span className="bb-sr">Dhaka time</span>
        </p>
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
            <Link
              href={routes.meeting(meeting.id)}
              className={cx(
                "type-ui min-w-0 rounded-control font-semibold text-text no-underline hover:underline focus-visible:shadow-focus focus-visible:outline-none",
                cancelled && "text-text-muted line-through",
              )}
            >
              {meeting.title}
            </Link>
            {cancelled ? <CancelledTag onPanel /> : <TimingTag meeting={meeting} now={now} onPanel />}
          </div>
          <p className="bb-muted m-0 flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 type-meta">
            <MeetingPlace meeting={meeting} />
            {meeting.project ? <span className="truncate">{meeting.project.name}</span> : <span>Company-wide</span>}
            <span className="truncate">Organiser: {meeting.isOrganizer ? "you" : meeting.organizer.name}</span>
          </p>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2 pl-[68px] md:shrink-0 md:justify-end md:pl-0">
        <AvatarStack people={people} size="sm" max={4} noun="people" className="max-sm:hidden" />
        {past ? (
          <>
            {meeting.hasNotes && (
              <StatusTag tone="neutral" icon={FileText} onPanel>
                Notes
              </StatusTag>
            )}
            {meeting.openActionItems > 0 && (
              <StatusTag tone="amber" icon={ListChecks} onPanel>
                {meeting.openActionItems} open {meeting.openActionItems === 1 ? "item" : "items"}
              </StatusTag>
            )}
          </>
        ) : meeting.isOrganizer ? (
          <OrganizerTag onPanel />
        ) : meeting.isInvited && !cancelled ? (
          <ResponseTag response={meeting.myResponse} onPanel />
        ) : null}
        {canAnswer && onRespond && (
          <QuickResponse
            value={meeting.myResponse}
            title={meeting.title}
            busy={responding}
            onChange={(response) => onRespond(meeting, response)}
          />
        )}
        {joinable && meeting.link && (
          <a className="bb-btn bb-btn--secondary bb-btn--sm" href={meeting.link} target="_blank" rel="noopener noreferrer">
            <Video className="bb-ico" aria-hidden />
            Join<span className="bb-sr"> {meeting.title} (opens in a new tab)</span>
          </a>
        )}
      </div>
    </li>
  );
}
