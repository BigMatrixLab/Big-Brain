"use client";

import { useCallback, useRef, useState, type ReactNode } from "react";
import NextLink from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { BookOpen, CalendarX, LayoutGrid } from "lucide-react";
import { logWeekFor, shiftLogWeek } from "@big-brain/shared";
import type { LogBookEntry, LogBookWeekSummary } from "@big-brain/types";
import { Alert, EmptyState, LoadingRegion, LogEntry, RoleBadge, Skeleton } from "@big-brain/ui";
import { api } from "@/shared/api/client";
import { useResource } from "@/shared/data/use-resource";
import { routes } from "@/shared/nav/routes";
import { useViewer } from "@/shared/session/viewer";
import { firstName } from "@/shared/utils/names";
import { PageHeader, usePageTitle } from "@/shell/page-header";
import { NoAccess, PageError } from "@/shell/states";
import { HistoryModal } from "../components/history-modal";
import { PastWeeks } from "../components/past-weeks";
import { WeekCard } from "../components/week-card";
import { WeekEditor } from "../components/week-editor";
import { logBookHref } from "../lib/hrefs";
import { countWeeks, logBookOf, weekName } from "../lib/week-format";

const WEEKS_SHOWN = 10;

function NoAccessTitled({ children }: { children: ReactNode }) {
  usePageTitle("Log Book");
  return <NoAccess>{children}</NoAccess>;
}

/** A link styled as a button. */
function ButtonLink({ href, children, variant = "secondary" }: { href: string; children: ReactNode; variant?: "solid" | "secondary" }) {
  return (
    <NextLink href={href} className={`bb-btn bb-btn--${variant}`}>
      {children}
    </NextLink>
  );
}

function EditorSkeleton() {
  return (
    <LoadingRegion label="Loading this week" className="flex min-w-0 flex-col gap-4">
      <div className="flex items-center justify-between gap-2">
        <Skeleton shape="block" width={32} height={32} className="rounded-control" />
        <Skeleton width={180} />
        <Skeleton shape="block" width={32} height={32} className="rounded-control" />
      </div>
      <div className="grid grid-cols-5 gap-2">
        {[0, 1, 2, 3, 4].map((i) => (
          <Skeleton key={i} shape="block" height={54} className="rounded-control" />
        ))}
      </div>
      <div className="flex flex-col gap-3 rounded-card border border-separator bg-surface p-4">
        <Skeleton width="40%" />
        <Skeleton width="85%" />
        <Skeleton width="65%" />
        <Skeleton width="75%" />
      </div>
    </LoadingRegion>
  );
}

/** Missing weeks of the signed-in person, with a way to fill in the oldest. */
function MissingWeeksAlert({ weeks, selectedWeekId }: { weeks: LogBookWeekSummary[]; selectedWeekId?: string }) {
  const missing = weeks.filter((w) => w.status === "missing").reverse();
  if (missing.length === 0) return null;
  const next = missing.find((w) => w.weekId !== selectedWeekId);
  const names = missing.map((w) => weekName(w.weekId));
  const list = names.length > 1 ? `${names.slice(0, -1).join(", ")} and ${names.at(-1)}` : names[0];
  return (
    <Alert
      tone="danger"
      title={missing.length === 1 ? "One week is missing" : `${countWeeks(missing.length)} are missing`}
      actions={
        next ? (
          <ButtonLink href={logBookHref({ weekId: next.weekId })}>
            <CalendarX className="bb-ico" aria-hidden />
            Fill in {weekName(next.weekId).toLowerCase()}
          </ButtonLink>
        ) : undefined
      }
    >
      {list}.{" "}
      {missing.length === 1 ? "You can still fill it in; it will be marked Late." : "You can still fill them in; they will be marked Late."}
    </Alert>
  );
}

/**
 * My Log Book (HANDOFF.md page 14). The signed-in person's weekly log with
 * auto-save, past weeks and edit history. Admins and Superadmins open someone
 * else's log read-only with `?person=`. The CEO sees the exempt state.
 */
export default function MyLogBookPage() {
  return (
    <div className="bb-cq">
      <MyLogBook />
    </div>
  );
}

function MyLogBook() {
  const params = useSearchParams();
  const router = useRouter();
  const { viewer, can } = useViewer();
  const weekParam = params.get("week") ?? undefined;
  const personParam = params.get("person") ?? undefined;
  const personId = personParam && personParam !== viewer.id ? personParam : undefined;
  const isOther = personId !== undefined;
  const [historyFor, setHistoryFor] = useState<string | null>(null);

  const entry = useResource(() => api.logBook.week({ weekId: weekParam, personId }), [weekParam, personId]);
  const weeks = useResource(() => api.logBook.weeks({ personId, count: WEEKS_SHOWN }), [personId]);

  // Keep the person's name in the title while the next week loads.
  const lastPerson = useRef<LogBookEntry["person"] | null>(null);
  if (entry.status === "ready") lastPerson.current = entry.data.person;
  const person = isOther && lastPerson.current?.id === personId ? lastPerson.current : null;

  const hrefFor = useCallback((weekId: string) => logBookHref({ weekId, personId }), [personId]);
  const goToWeek = (weekId: string) => router.push(hrefFor(weekId));

  const updateWeekList = useCallback(
    (next: LogBookEntry) => {
      weeks.setData((list) =>
        list.map((w) =>
          w.weekId === next.weekId
            ? { ...w, status: next.status, lineCount: next.lines.length, submittedAt: next.submittedAt, editCount: next.editCount }
            : w,
        ),
      );
    },
    [weeks.setData], // eslint-disable-line react-hooks/exhaustive-deps
  );

  // Members may only read their own log. The API refuses too; this only explains.
  if (isOther && !can("admin")) return <NoAccessTitled>You can only read your own Log Book.</NoAccessTitled>;

  const exempt = !isOther && entry.status === "ready" && entry.data.status === "exempt";
  const header = exempt ? (
    <PageHeader title="Log Book" description="The weekly log of what each person did." />
  ) : isOther ? (
    <PageHeader
      title={person ? logBookOf(person.name) : "Log Book"}
      breadcrumbs={[{ label: "Log Book grid", href: routes.logBookTeam }]}
      description={
        person ? (
          <span className="inline-flex flex-wrap items-center gap-2">
            <RoleBadge role={person.role} />
            <span>Read only. Only {firstName(person.name)} can change this log.</span>
          </span>
        ) : (
          "Read only."
        )
      }
    />
  ) : (
    <PageHeader
      title="Log Book"
      description="What you did each week, in a few short lines. Due by Thursday 11:59 PM, Dhaka time."
      actions={
        can("admin") ? (
          <ButtonLink href={routes.logBookTeam}>
            <LayoutGrid className="bb-ico" aria-hidden />
            Open team grid
          </ButtonLink>
        ) : undefined
      }
    />
  );

  if (entry.status === "error") {
    if (entry.error.code === "invalid_input") {
      return (
        <>
          {header}
          <div className="flex justify-center py-10">
            <EmptyState
              icon={CalendarX}
              title="That week cannot be shown"
              headingLevel={2}
              panel
              className="w-full max-w-lg"
              action={<ButtonLink href={logBookHref({ personId })}>Go to this week</ButtonLink>}
            >
              {entry.error.message}
            </EmptyState>
          </div>
        </>
      );
    }
    if (entry.error.code === "forbidden") return <NoAccessTitled>{entry.error.message}</NoAccessTitled>;
    return (
      <>
        {header}
        <PageError error={entry.error} onRetry={entry.reload} title="Could not load this week" />
      </>
    );
  }

  const data = entry.status === "ready" ? entry.data : null;

  // The CEO does not write a Log Book.
  if (data?.status === "exempt") {
    return (
      <>
        {header}
        <div className="flex justify-center py-10">
          <EmptyState
            icon={BookOpen}
            title={isOther ? `${data.person.name} is exempt from the Log Book` : "You are exempt from the Log Book"}
            headingLevel={2}
            panel
            className="w-full max-w-lg"
            action={
              can("admin") ? (
                <ButtonLink href={routes.logBookTeam} variant="solid">
                  <LayoutGrid className="bb-ico" aria-hidden />
                  Open team grid
                </ButtonLink>
              ) : undefined
            }
          >
            {isOther
              ? "The CEO does not write a weekly log, so there is nothing to read here."
              : "As CEO you do not write a weekly log. You can read everyone's logs in the team grid."}
          </EmptyState>
        </div>
      </>
    );
  }

  const week = data ? logWeekFor(data.start) : null;
  const previous = data && week && data.weekId > data.firstWeekId ? shiftLogWeek(week, -1).id : undefined;
  const next = data && week && Date.parse(data.now) > week.end.getTime() ? shiftLogWeek(week, 1).id : undefined;

  return (
    <>
      {header}
      {/* Same split as the Dashboard: "Your weeks" takes one third, as wide as Team. */}
      <div className="bb-split grid grid-cols-1 items-start gap-6 lg:grid-cols-3">
        <div className="flex min-w-0 flex-col gap-4 lg:col-span-2">
          {!isOther && weeks.status === "ready" && <MissingWeeksAlert weeks={weeks.data} selectedWeekId={data?.weekId} />}
          {!data ? (
            <EditorSkeleton />
          ) : data.editable ? (
            <WeekEditor
              key={`${data.person.id}:${data.weekId}`}
              entry={data}
              onEntryChange={updateWeekList}
              onPreviousWeek={previous ? () => goToWeek(previous) : undefined}
              onNextWeek={next ? () => goToWeek(next) : undefined}
              onViewHistory={() => setHistoryFor(data.weekId)}
            />
          ) : (
            <div className="flex min-w-0 flex-col gap-4">
              <WeekCard
                title={`${firstName(data.person.name)}'s week`}
                status={data.status}
                lineCount={data.lines.length}
                submittedAt={data.submittedAt}
                week={data.weekId}
                now={data.now}
                loggedDays={Array.from(new Set(data.lines.flatMap((l) => (l.day ? [l.day] : []))))}
                submitted={data.status === "submitted" || data.status === "late"}
                onPreviousWeek={previous ? () => goToWeek(previous) : undefined}
                onNextWeek={next ? () => goToWeek(next) : undefined}
              />
              <LogEntry
                week={data.weekId}
                now={data.now}
                lines={data.lines}
                status={data.status}
                editable={false}
                author={data.person}
                submittedAt={data.submittedAt ?? undefined}
                editCount={data.editCount}
                onViewHistory={data.submittedAt ? () => setHistoryFor(data.weekId) : undefined}
              />
            </div>
          )}
        </div>
        <PastWeeks
          weeks={weeks}
          selectedWeekId={data?.weekId}
          hrefFor={hrefFor}
          title={isOther ? (person ? `${firstName(person.name)}'s weeks` : "Weeks") : "Your weeks"}
          emptyText={isOther ? "Weeks appear here from this person's first week." : "Your weeks appear here from your first week."}
        />
      </div>
      {historyFor && <HistoryModal weekId={historyFor} personId={personId} onClose={() => setHistoryFor(null)} />}
    </>
  );
}
