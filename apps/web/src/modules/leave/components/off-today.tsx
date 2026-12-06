"use client";

import Link from "next/link";
import { CalendarCheck } from "lucide-react";
import type { EntityId, LeaveCalendarEntry } from "@big-brain/types";
import { dhakaDayKey } from "@big-brain/shared";
import { Avatar, LoadingRegion, Note, Panel, SkeletonItem, StatusTag } from "@big-brain/ui";
import { api } from "@/shared/api/client";
import { useResource, type ResourceResult } from "@/shared/data/use-resource";
import { routes } from "@/shared/nav/routes";
import { entriesOnDay, holidayMap, PART_LABEL } from "../lib/leave-view";
import { LeaveError } from "./leave-parts";
import { PersonLink } from "@/shared/people/person-link";

/** Who is off today (Dhaka), as the API lets the viewer see it. Nobody shows on a weekend or a company holiday. */
export function useOffToday(entity: EntityId | "all" = "all"): ResourceResult<LeaveCalendarEntry[]> {
  const today = dhakaDayKey(Date.now());
  return useResource(async () => {
    const calendar = await api.leave.calendar({ from: today, to: today, entity });
    return entriesOnDay(calendar.entries, today, holidayMap(calendar.holidays));
  }, [today, entity]);
}

/** A list of people off today. Names only unless the API sent the type (Superadmins). */
export function OffTodayList({ entries }: { entries: LeaveCalendarEntry[] }) {
  return (
    <ul className="m-0 flex list-none flex-col gap-2.5 p-0" aria-label="People off today">
      {entries.map((e) => (
        <li key={e.id} className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <Avatar name={e.person.name} color={e.person.role.color} src={e.person.avatarUrl} size="sm" />
          <PersonLink person={e.person} className="min-w-0 text-text" />
          <span className="bb-muted type-meta">
            {e.type ? `${e.type.name}, ` : ""}
            {e.startOn === e.endOn && e.part !== "full" ? PART_LABEL[e.part].toLowerCase() : "all day"}
          </span>
          {e.status === "pending" ? (
            <StatusTag status="pending" onPanel>
              Pending
            </StatusTag>
          ) : null}
        </li>
      ))}
    </ul>
  );
}

/** The skeleton, error, empty and list states for people off today. */
export function OffTodayBody({ off }: { off: ResourceResult<LeaveCalendarEntry[]> }) {
  if (off.status === "loading") {
    return (
      <LoadingRegion label="Loading who is off today" className="flex flex-col gap-3">
        <SkeletonItem />
        <SkeletonItem />
      </LoadingRegion>
    );
  }
  if (off.status === "error") return <LeaveError title="Could not load who is off" message={off.error.message} onRetry={off.reload} />;
  if (off.data.length === 0) {
    return (
      <>
        <p className="m-0 flex flex-wrap items-center gap-x-2 gap-y-1 fui:hidden">
          <CalendarCheck className="bb-ico text-accent-text" aria-hidden />
          <span className="font-semibold text-text">Nobody is off today.</span>
          <span className="bb-muted type-meta">Everyone is in, or today is a weekend or a company holiday.</span>
        </p>
        <Note icon={CalendarCheck} className="standard:hidden">
          Nobody is off today. Everyone is in, or today is a weekend or a company holiday.
        </Note>
      </>
    );
  }
  return <OffTodayList entries={off.data} />;
}

/** Home card: names of people off today, with a link to the team calendar. */
export function OffTodayPanel() {
  const off = useOffToday();
  return (
    <Panel
      title="Off today"
      className="bb-home__off"
      headingLevel={2}
      icon={CalendarCheck}
      meta={off.status === "ready" ? `${off.data.length} ${off.data.length === 1 ? "person" : "people"}` : undefined}
      actions={
        <Link href={`${routes.leave}?tab=calendar`} className="bb-link type-meta font-semibold">
          Team calendar
        </Link>
      }
    >
      <OffTodayBody off={off} />
    </Panel>
  );
}

/** "On leave" tag for a person's profile when they have approved leave today. Renders nothing otherwise. */
export function OnLeaveTag({ personId, onPanel }: { personId: string; onPanel?: boolean }) {
  const off = useOffToday();
  const entry = off.status === "ready" ? off.data.find((e) => e.person.id === personId && e.status === "approved") : undefined;
  if (!entry) return null;
  return (
    <StatusTag tone="signal" icon={CalendarCheck} onPanel={onPanel}>
      On leave
    </StatusTag>
  );
}
