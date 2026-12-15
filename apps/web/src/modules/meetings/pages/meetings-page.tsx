"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Calendar, Headphones, History, Link as LinkIcon, ListFilter, Plus, RotateCcw, SearchX } from "lucide-react";
import type { MeetingPlanningOptions, MeetingSummary } from "@big-brain/types";
import { displayDayKey, displayHour, formatShortDate } from "@big-brain/shared";
import {
  CardScroll,
  Button,
  EmptyState,
  FilterChips,
  LoadingRegion,
  Menu,
  Note,
  Panel,
  SegmentedControl,
  Select,
  Skeleton,
  SkeletonItem,
  TimeRail,
  useToast,
  type TimeRailEvent,
} from "@big-brain/ui";
import { api } from "@/shared/api/client";
import { useResource } from "@/shared/data/use-resource";
import { routes } from "@/shared/nav/routes";
import { useViewer } from "@/shared/session/viewer";
import { useEntityFilter } from "@/shell/entity-filter";
import { PageHeader } from "@/shell/page-header";
import { PageError } from "@/shell/states";
import { GuestMeetingsSection } from "@/modules/voice/components/guest-meetings-section";
import { InstantMeetingDialog } from "../components/instant-meeting-dialog";
import { MeetingFormSheet } from "../components/meeting-form-sheet";
import { MeetingPlace, MeetingRow } from "../components/meeting-row";
import { useNow } from "../components/use-debounced";
import { isNext7, next7Bounds } from "../lib/next7";
import { displayDayBounds, formatTimeRange, groupByDhakaDay } from "../lib/time";

type View = "upcoming" | "past";

const VIEW_OPTIONS: Array<{ value: View; label: string; icon: typeof Calendar }> = [
  { value: "upcoming", label: "Upcoming", icon: Calendar },
  { value: "past", label: "Past", icon: History },
];

/** Meetings (HANDOFF.md page 13): today on a time rail, then upcoming or past meetings by day. */
export default function MeetingsPage() {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const view: View = params.get("view") === "past" ? "past" : "upcoming";
  const projectId = params.get("project") ?? "";
  // `?filter=next7` (the Dashboard's Meetings number links here): every meeting today and in the next 7 days, ended ones included (Admins see all of them, others their own).
  const next7 = isNext7(params.get("filter"));
  const { entity } = useEntityFilter();
  const { toast } = useToast();
  const now = useNow();
  const [creating, setCreating] = useState(false);
  const [meetingNow, setMeetingNow] = useState(false);
  const [guestOpen, setGuestOpen] = useState(false);
  const { viewer, can } = useViewer();

  const setParams = (next: { view?: View; project?: string; filter?: null }) => {
    const search = new URLSearchParams(params.toString());
    if (next.filter === null) search.delete("filter");
    if (next.view !== undefined) {
      if (next.view === "upcoming") search.delete("view");
      else search.set("view", next.view);
      search.delete("filter");
    }
    if (next.project !== undefined) {
      if (next.project) search.set("project", next.project);
      else search.delete("project");
    }
    const query = search.toString();
    router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false });
  };

  const options = useResource(() => api.meetings.options(), []);
  const todayKey = displayDayKey(now);
  const today = useResource(() => api.meetings.list({ ...displayDayBounds(todayKey), entity }), [todayKey, entity]);
  const list = useResource(
    () =>
      api.meetings.list(
        next7
          ? { ...next7Bounds(todayKey, Date.now()), show: "all", projectId: projectId || undefined, entity }
          : { range: view, projectId: projectId || undefined, entity },
      ),
    [view, projectId, entity, next7, todayKey],
  );

  const planning: MeetingPlanningOptions | null = options.status === "ready" ? options.data : null;
  const canCreate = planning?.canCreate ?? false;
  const projectName = planning?.projects.find((p) => p.id === projectId)?.name;

  return (
    <>
      <PageHeader
        title="Meetings"
        description="Meetings you are invited to or organise. Times are Dhaka time."
        actions={
          <>
            {/* Only Admins and Superadmins make meetings and guest links; everyone else joins what they are invited to. */}
            {can("admin") ? (
              <>
                <Button variant="secondary" icon={LinkIcon} onClick={() => setGuestOpen(true)}>
                  Guest meeting
                </Button>
                {/* New meeting: Meet now calls people straight away; Schedule picks a time. */}
                <Menu
                  label="New meeting"
                  align="start"
                  trigger={
                    <Button variant="solid" icon={Plus}>
                      New meeting
                    </Button>
                  }
                  items={[
                    { id: "now", label: "Meet now", icon: Headphones, description: "Call people straight away", disabled: !planning, onSelect: () => setMeetingNow(true) },
                    ...(canCreate ? [{ id: "schedule", label: "Schedule a meeting", icon: Calendar, description: "Pick a time and invite people", onSelect: () => setCreating(true) }] : []),
                  ]}
                />
              </>
            ) : null}
          </>
        }
      />

      <div className="flex flex-col gap-6">
        <TodaySection today={today} now={now} />

        {can("admin") ? <GuestMeetingsSection creating={guestOpen} onCreatingChange={setGuestOpen} /> : null}

        <section aria-labelledby="meetings-list-heading" className="flex flex-col gap-4">
          <h2 id="meetings-list-heading" className="bb-sr">
            {view === "past" ? "Past meetings" : "Upcoming meetings"}
          </h2>
          <div className="flex flex-wrap items-end justify-between gap-3">
            <SegmentedControl label="Show meetings" options={VIEW_OPTIONS} value={view} onValueChange={(v) => setParams({ view: v })} />
            <Select
              label="Project"
              className="w-full sm:w-64"
              icon={ListFilter}
              value={projectId}
              options={[{ value: "", label: "All my meetings" }, ...(planning?.projects ?? []).map((p) => ({ value: p.id, label: p.name }))]}
              onChange={(e) => setParams({ project: e.target.value })}
              disabled={!planning}
            />
          </div>
          {next7 ? (
            <FilterChips
              filters={[{ id: "next7", field: "Meetings", value: "Every meeting, today and the next 7 days", icon: Calendar }]}
              onRemove={() => setParams({ filter: null })}
              label="Active meeting filters"
            />
          ) : null}
          {projectId && projectName && (
            <Note>Showing every {projectName} meeting, including ones you are not invited to.</Note>
          )}

          <MeetingList
            view={view}
            list={list}
            now={now}
            projectName={projectId ? (projectName ?? "this project") : null}
            onClearProject={() => setParams({ project: "" })}
            onCreate={canCreate ? () => setCreating(true) : undefined}
          />
        </section>
      </div>

      <InstantMeetingDialog open={meetingNow} onClose={() => setMeetingNow(false)} people={(planning?.people ?? []).filter((p) => p.id !== viewer.id)} />
      {planning && (
        <MeetingFormSheet
          open={creating}
          onClose={() => setCreating(false)}
          options={planning}
          projectId={projectId && planning.projects.some((p) => p.id === projectId && p.canCreate) ? projectId : undefined}
          onSaved={(meeting) => {
            setCreating(false);
            list.reload();
            today.reload();
            toast({
              title: meeting.series ? "Repeating meeting created" : "Meeting created",
              description: `${meeting.invitees.length} ${meeting.invitees.length === 1 ? "person was" : "people were"} invited.`,
              action: { label: "View meeting", onClick: () => router.push(routes.meeting(meeting.id)) },
            });
          }}
        />
      )}
    </>
  );
}

type ListResource = ReturnType<typeof useResource<MeetingSummary[]>>;

function TodaySection({ today, now }: { today: ListResource; now: number }) {
  const router = useRouter();
  const events: TimeRailEvent[] = useMemo(
    () =>
      today.status === "ready"
        ? today.data
            .filter((m) => m.status === "scheduled")
            .map((m) => ({ id: m.id, title: m.title, start: m.start, end: m.end, kind: m.kind, place: m.kind === "online" ? "Online" : (m.place ?? undefined) }))
        : [],
    [today],
  );
  const live = today.status === "ready" ? today.data.filter((m) => m.status === "scheduled") : [];
  const next = live.find((m) => Date.parse(m.end) > now);
  const startHour = Math.min(9, ...live.map((m) => displayHour(m.start)));
  const endHour = Math.max(17, ...live.map((m) => Math.min(24, (displayDayKey(m.end) !== displayDayKey(m.start) ? 23 : displayHour(m.end)) + 1)));

  return (
    <Panel
      title="Today"
      headingLevel={2}
      icon={Calendar}
      meta={
        today.status === "ready" ? `${formatShortDate(now)} · ${live.length} ${live.length === 1 ? "meeting" : "meetings"}` : formatShortDate(now)
      }
    >
      {today.status === "loading" ? (
        <LoadingRegion label="Loading today's meetings" className="flex flex-col gap-3">
          <Skeleton shape="block" height={56} />
          <Skeleton width="40%" />
        </LoadingRegion>
      ) : today.status === "error" ? (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p role="alert" className="m-0 type-ui text-danger">Could not load today&apos;s meetings. {today.error.message}</p>
          <Button size="sm" icon={RotateCcw} onClick={today.reload}>
            Retry
          </Button>
        </div>
      ) : (
        <div className="flex flex-col gap-3">
          <TimeRail
            label="Meetings today"
            events={events}
            startHour={startHour}
            endHour={endHour}
            hourStep={2}
            onEventSelect={(event) => router.push(routes.meeting(event.id))}
            empty="No meetings today"
          />
          {next ? (
            <p className="bb-muted m-0 flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 type-meta">
              <span className="font-semibold text-text">{Date.parse(next.start) <= now ? "On now:" : "Next:"}</span>
              <Link href={routes.meeting(next.id)} className="bb-link">
                {next.title}
              </Link>
              <span>{formatTimeRange(next.start, next.end)}</span>
              <MeetingPlace meeting={next} />
            </p>
          ) : (
            <Note>{live.length > 0 ? "That is all for today." : "Your day is free of meetings."}</Note>
          )}
        </div>
      )}
    </Panel>
  );
}

interface MeetingListProps {
  view: View;
  list: ListResource;
  now: number;
  projectName: string | null;
  onClearProject: () => void;
  onCreate?: () => void;
}

function MeetingList({ view, list, now, projectName, onClearProject, onCreate }: MeetingListProps) {
  if (list.status === "loading") {
    return (
      <LoadingRegion label={view === "past" ? "Loading past meetings" : "Loading upcoming meetings"} className="flex flex-col gap-3">
        <Skeleton width={120} />
        <div className="flex flex-col gap-5 rounded-card border border-separator bg-surface p-4">
          {[0, 1, 2, 3].map((i) => (
            <SkeletonItem key={i} />
          ))}
        </div>
      </LoadingRegion>
    );
  }
  if (list.status === "error") {
    return <PageError error={list.error} onRetry={list.reload} title={view === "past" ? "Could not load past meetings" : "Could not load your meetings"} />;
  }

  if (list.data.length === 0) {
    if (projectName) {
      return (
        <EmptyState
          icon={SearchX}
          panel
          headingLevel={3}
          title={view === "past" ? `No past meetings for ${projectName}` : `No upcoming meetings for ${projectName}`}
          action={
            <Button variant="secondary" onClick={onClearProject}>
              Show all my meetings
            </Button>
          }
        >
          Try the other tab, or clear the project filter.
        </EmptyState>
      );
    }
    return view === "past" ? (
      <EmptyState icon={History} panel headingLevel={3} title="No past meetings">
        Meetings you were invited to show here after they end, with their notes.
      </EmptyState>
    ) : (
      <EmptyState
        icon={Calendar}
        panel
        headingLevel={3}
        title="No upcoming meetings"
        action={
          onCreate ? (
            <Button icon={Plus} onClick={onCreate}>
              New meeting
            </Button>
          ) : undefined
        }
      >
        When someone invites you to a meeting, it shows here.
      </EmptyState>
    );
  }

  const groups = groupByDhakaDay(list.data, now);
  return (
    <div className="flex flex-col gap-5">
      {groups.map((group) => (
        <section key={group.dayKey} aria-labelledby={`day-${group.dayKey}`} className="flex flex-col gap-2">
          <h3 id={`day-${group.dayKey}`} className="bb-label m-0 flex items-baseline gap-2">
            <span className="text-text">{group.label}</span>
            {group.relative && <span className="font-normal">{group.relative}</span>}
            <span className="bb-sr">
              , {group.items.length} {group.items.length === 1 ? "meeting" : "meetings"}
            </span>
          </h3>
          <div className="bb-panel bb-cut">
            <CardScroll>
              <ul className="m-0 list-none p-0">
                {group.items.map((meeting) => (
                  <MeetingRow
                    key={meeting.id}
                    meeting={meeting}
                    now={now}
                    past={view === "past"}
                  />
                ))}
              </ul>
            </CardScroll>
          </div>
        </section>
      ))}
    </div>
  );
}
