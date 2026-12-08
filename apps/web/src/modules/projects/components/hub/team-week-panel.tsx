"use client";

import Link from "next/link";
import { CalendarCheck, CalendarDays, Mic } from "lucide-react";
import type { Project, ProjectAvailability } from "@big-brain/types";
import { formatShortDayKey } from "@big-brain/shared";
import { Avatar, LoadingRegion, Note, Panel, SkeletonItem, StatusTag } from "@big-brain/ui";
import { api } from "@/shared/api/client";
import { useResource, type ResourceResult } from "@/shared/data/use-resource";
import { routes } from "@/shared/nav/routes";
import { PersonLink } from "@/shared/people/person-link";
import { LeaveError } from "@/modules/leave/components/leave-parts";
import { leaveWord, membersOff, offDaysLabel, teamWeek } from "../../lib/hub";

/**
 * Overview panel: who in the team is off this week (Sunday to Thursday, Dhaka), from Leave. Members see "On leave";
 * Superadmins see the type. Join meeting opens the project's meeting room in Chat and is left out when there is none.
 */
export function TeamWeekPanel({ project }: { project: Project }) {
  const week = teamWeek();
  const availability = useResource(() => api.projects.availability(project.id, week), [project.id, week.from, week.to]);
  const off = availability.status === "ready" ? membersOff(availability.data.members) : [];

  return (
    <Panel
      title="Team this week"
      icon={CalendarDays}
      headingLevel={2}
      actions={
        project.voiceChannelId ? (
          <Link href={routes.voice(project.voiceChannelId)} className="bb-btn bb-btn--secondary bb-btn--sm">
            <Mic className="bb-ico" aria-hidden />
            Join meeting
          </Link>
        ) : undefined
      }
    >
      <p className="bb-muted type-meta m-0 mb-3">
        {formatShortDayKey(week.from)} to {formatShortDayKey(week.to)}
        {availability.status === "ready" ? ` · ${availability.data.offCount} of ${availability.data.memberCount} off` : ""}
      </p>
      <TeamWeekBody availability={availability} off={off} />
    </Panel>
  );
}

function TeamWeekBody({ availability, off }: { availability: ResourceResult<ProjectAvailability>; off: ProjectAvailability["members"] }) {
  if (availability.status === "loading") {
    return (
      <LoadingRegion label="Loading who is off this week" className="flex flex-col gap-3">
        <SkeletonItem />
        <SkeletonItem />
      </LoadingRegion>
    );
  }
  if (availability.status === "error") {
    return <LeaveError title="Could not load who is off" message={availability.error.message} onRetry={availability.reload} />;
  }
  if (off.length === 0) {
    return (
      <>
        <p className="m-0 flex flex-wrap items-center gap-x-2 gap-y-1 fui:hidden">
          <CalendarCheck className="bb-ico text-accent-text" aria-hidden />
          <span className="font-semibold text-text">Everyone is in.</span>
          <span className="bb-muted type-meta">Nobody on the team has leave this week.</span>
        </p>
        <Note icon={CalendarCheck} className="standard:hidden">
          Everyone is in. Nobody on the team has leave this week.
        </Note>
      </>
    );
  }
  return (
    <ul className="m-0 flex list-none flex-col gap-2.5 p-0" aria-label="People off this week">
      {off.map((m) => (
        <li key={m.person.id} className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <Avatar name={m.person.name} color={m.person.role.color} src={m.person.avatarUrl} size="sm" />
          <PersonLink person={m.person} className="min-w-0 text-text" />
          <StatusTag tone="signal" icon={CalendarCheck} onPanel>
            {leaveWord(m)}
          </StatusTag>
          <span className="bb-muted type-meta">{offDaysLabel(m.leaveDays)}</span>
        </li>
      ))}
    </ul>
  );
}
