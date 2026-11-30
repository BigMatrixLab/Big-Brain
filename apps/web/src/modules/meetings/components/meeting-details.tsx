"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { ArrowRight, Clock, ExternalLink, FolderKanban, Globe, MapPin, Repeat, User, Video } from "lucide-react";
import type { Meeting } from "@big-brain/types";
import { displayDayKey, formatDayKey, formatTime, timeZoneLabel } from "@big-brain/shared";
import { Avatar } from "@big-brain/ui";
import { roomIdFromLink } from "@/modules/voice/lib/room-link";
import { routes } from "@/shared/nav/routes";
import { describeRecurrence } from "../lib/recurrence";
import { formatDuration } from "../lib/time";
import { PersonLink } from "@/shared/people/person-link";

const ENTITY_LABEL = { solutions: "Company", lab: "Lab" } as const;

/** "10:00 AM" as the clock and the AM/PM part, so the period can be set smaller. */
function clock(at: string): { time: string; period: string } {
  const text = formatTime(at);
  const m = /^(.*?)\s*(AM|PM)$/i.exec(text);
  return m ? { time: m[1] ?? text, period: m[2] ?? "" } : { time: text, period: "" };
}

/** "Google Meet" for a meet.google.com link, and so on; "Video call" for others. */
function callService(link: string | null): string {
  if (!link) return "Video call";
  if (roomIdFromLink(link)) return "Big Brain room";
  try {
    const host = new URL(link).hostname.replace(/^www\./, "");
    if (host === "meet.google.com") return "Google Meet";
    if (host.endsWith("zoom.us")) return "Zoom";
    if (host.endsWith("teams.microsoft.com") || host.endsWith("teams.live.com")) return "Microsoft Teams";
    return host;
  } catch {
    return "Video call";
  }
}

function Fact({ icon: Icon, label, children, sub }: { icon: typeof Clock; label: string; children: ReactNode; sub?: ReactNode }) {
  return (
    <div className="bb-mtgfact">
      <dt className="bb-mtgfact__label">
        <Icon className="bb-ico" aria-hidden />
        {label}
      </dt>
      <dd className="bb-mtgfact__value">{children}</dd>
      {sub ? <dd className="bb-mtgfact__sub">{sub}</dd> : null}
    </div>
  );
}

/**
 * The meeting's facts: a date tile and the time as a large readout, then
 * Where, Project and Organiser as tiles. The page header carries only the
 * title and status, so nothing is said twice.
 */
export function MeetingDetails({ meeting }: { meeting: Meeting }) {
  const [dow, day, mon, year] = formatDayKey(displayDayKey(meeting.start)).split(" ");
  const from = clock(meeting.start);
  const to = clock(meeting.end);
  const samePeriod = from.period === to.period;
  const online = meeting.kind === "online";

  return (
    <div className="bb-mtgdetails">
      <div className="bb-mtgwhen">
        <p className="bb-mtgdate m-0">
          <span className="bb-mtgdate__dow">{dow}</span>
          <span className="bb-mtgdate__day">{day}</span>
          <span className="bb-mtgdate__mon">
            {mon} {year}
          </span>
        </p>
        <div className="flex min-w-0 flex-col gap-1.5">
          <span className="bb-mtgfact__label">
            <Clock className="bb-ico" aria-hidden />
            When
          </span>
          <p className="bb-mtgtime m-0">
            <span>
              {from.time}
              {samePeriod ? null : <small> {from.period}</small>}
            </span>
            <ArrowRight className="bb-ico bb-mtgtime__arrow" aria-hidden />
            <span className="bb-sr"> to </span>
            <span>
              {to.time}
              <small> {to.period}</small>
            </span>
          </p>
          <p className="bb-mtgtime__meta m-0">
            <span className="bb-mtgchip">{formatDuration(meeting.start, meeting.end)}</span>
            <span className="bb-mtgchip">
              <Globe className="bb-ico" aria-hidden />
              {timeZoneLabel(meeting.start)} time
            </span>
            {meeting.series ? (
              <span className="bb-mtgchip">
                <Repeat className="bb-ico" aria-hidden />
                {describeRecurrence(meeting.series.recurrence, meeting.series.start)}
              </span>
            ) : null}
          </p>
        </div>
      </div>

      <dl className="bb-mtgfacts m-0">
        <Fact
          icon={online ? Video : MapPin}
          label="Where"
          sub={online ? callService(meeting.link) : "In person"}
        >
          {online ? (
            meeting.link && roomIdFromLink(meeting.link) ? (
              <Link href={routes.voice(roomIdFromLink(meeting.link) ?? "")} className="bb-link inline-flex max-w-full items-center gap-1">
                Join the room
                <ArrowRight className="bb-ico shrink-0" aria-hidden />
              </Link>
            ) : meeting.link ? (
              <a href={meeting.link} className="bb-link inline-flex max-w-full items-center gap-1" target="_blank" rel="noopener noreferrer">
                <span className="truncate">{meeting.link.replace(/^https:\/\//, "")}</span>
                <ExternalLink className="bb-ico shrink-0" aria-hidden />
                <span className="bb-sr"> (opens in a new tab)</span>
              </a>
            ) : (
              "Online"
            )
          ) : (
            meeting.place
          )}
        </Fact>
        <Fact
          icon={FolderKanban}
          label="Project"
          sub={meeting.entityId ? ENTITY_LABEL[meeting.entityId] : "Both companies"}
        >
          {meeting.project ? (
            <Link className="bb-link" href={routes.project(meeting.project.id)}>
              {meeting.project.name}
            </Link>
          ) : (
            "Company-wide"
          )}
        </Fact>
        <Fact icon={User} label="Organiser" sub={meeting.isOrganizer ? `${meeting.organizer.role.name} · You` : meeting.organizer.role.name}>
          <span className="flex min-w-0 items-center gap-2">
            <Avatar name={meeting.organizer.name} color={meeting.organizer.role.color} src={meeting.organizer.avatarUrl} size="sm" />
            <PersonLink person={meeting.organizer} colored />
          </span>
        </Fact>
      </dl>
    </div>
  );
}

/** Agenda lines, without the "-", "*" or "1." people type in front of them. */
export function agendaItems(agenda: string): string[] {
  return agenda
    .split(/\r?\n/)
    .map((line) => line.replace(/^\s*(?:[-*•]|\d+[.)])\s+/, "").trim())
    .filter(Boolean);
}

/** The agenda as numbered points (01, 02, ...), one per line the organiser wrote. */
export function MeetingAgenda({ items }: { items: string[] }) {
  return (
    <ol className="bb-agenda m-0 list-none p-0">
      {items.map((item, i) => (
        <li key={i} className="bb-agenda__item">
          <span className="bb-agenda__num" aria-hidden>
            {String(i + 1).padStart(2, "0")}
          </span>
          <span className="min-w-0 flex-1 whitespace-pre-wrap break-words">{item}</span>
        </li>
      ))}
    </ol>
  );
}
