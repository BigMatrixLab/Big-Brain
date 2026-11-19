"use client";

import { useMemo, useState } from "react";
import NextLink from "next/link";
import { useRouter } from "next/navigation";
import { AlarmClock, CircleAlert, CircleCheck, ListFilter, Mail, UserPlus, Users } from "lucide-react";
import { formatShortDhakaDate, logWeekFor, recentLogWeeks } from "@big-brain/shared";
import type { LogBookGridRow, LogBookTeam } from "@big-brain/types";
import {
  Avatar,
  Button,
  EmptyState,
  LoadingRegion,
  Matrix,
  Modal,
  Panel,
  RoleName,
  SearchField,
  SegmentedControl,
  Select,
  SkeletonItem,
  StatCard,
  StatusTag,
  useToast,
  type MatrixPerson,
  type MatrixWeek,
} from "@big-brain/ui";
import { api } from "@/shared/api/client";
import { useAction, useResource } from "@/shared/data/use-resource";
import { routes } from "@/shared/nav/routes";
import { useViewer } from "@/shared/session/viewer";
import { ENTITY_FILTER_OPTIONS, useEntityFilter } from "@/shell/entity-filter";
import { PageHeader, usePageTitle } from "@/shell/page-header";
import { NoAccess, PageError, RequireLevel } from "@/shell/states";
import { useStoredValue } from "@/shell/storage";
import { logBookHref } from "../lib/hrefs";
import { countPeople, countWeeks, weekName, weekShortName } from "../lib/week-format";

type Range = "6" | "10";

const RANGE_OPTIONS: { value: Range; label: string }[] = [
  { value: "6", label: "6 weeks" },
  { value: "10", label: "10 weeks" },
];

const ALL_ROLES = "all";

function parseRange(raw: string | null): Range {
  return raw === "10" ? "10" : "6";
}

function toMatrixWeeks(weeks: { weekId: string; start: string }[]): MatrixWeek[] {
  return weeks.map((w) => ({ id: w.weekId, label: weekShortName(w.weekId), start: w.start }));
}

function toMatrixPerson(row: LogBookGridRow): MatrixPerson {
  return { id: row.person.id, name: row.person.name, roleColor: row.person.role.color, weeks: row.states };
}

/** People with missing weeks, most first, each linking to their oldest missing week. */
function MissingList({ rows, status }: { rows: LogBookGridRow[]; status: "loading" | "ready" }) {
  const missing = rows
    .filter((r) => r.missingCount > 0)
    .sort((a, b) => b.missingCount - a.missingCount || a.person.name.localeCompare(b.person.name));
  return (
    <Panel title="Missing weeks" icon={CircleAlert} iconTone="danger" bodyClassName="standard:p-2">
      {status === "loading" ? (
        <LoadingRegion label="Loading missing weeks" className="flex flex-col gap-4 p-2">
          {[0, 1, 2].map((i) => (
            <SkeletonItem key={i} leading="avatar" />
          ))}
        </LoadingRegion>
      ) : missing.length === 0 ? (
        <EmptyState icon={CircleCheck} tone="success" title="Nobody is missing a week">
          Everyone shown has logged every week so far.
        </EmptyState>
      ) : (
        <ul className="m-0 flex list-none flex-col gap-0.5 p-0">
          {missing.map((row) => (
            <li key={row.person.id}>
              <NextLink
                href={logBookHref({ personId: row.person.id, weekId: row.oldestMissingWeekId ?? undefined })}
                className="flex min-h-11 items-center gap-3 rounded-control px-3 py-2 text-text no-underline hover:bg-surface-raised focus-visible:shadow-focus focus-visible:outline-none"
              >
                <Avatar name={row.person.name} color={row.person.role.color} src={row.person.avatarUrl} size="sm" />
                <span className="flex min-w-0 flex-1 flex-col">
                  <RoleName name={row.person.name} color={row.person.role.color} className="truncate type-ui font-semibold" />
                  {row.oldestMissingWeekId && (
                    <span className="bb-muted type-meta">Oldest is {weekName(row.oldestMissingWeekId).toLowerCase()}</span>
                  )}
                </span>
                <StatusTag status="missing" onPanel>
                  {row.missingCount} missing
                </StatusTag>
              </NextLink>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}

interface RemindDialogProps {
  team: LogBookTeam;
  entityLabel: string | null;
  onClose: () => void;
}

/** Sending email cannot be undone, so it asks first and names everyone it goes to. */
function RemindDialog({ team, entityLabel, onClose }: RemindDialogProps) {
  const { toast } = useToast();
  const { entity } = useEntityFilter();
  const [remind, state] = useAction(() => api.logBook.remind({ entity }));
  const people = team.rows.filter((r) => r.missingCount > 0);
  const send = async () => {
    const result = await remind();
    if (!result) return;
    onClose();
    toast({
      title: result.sent === 1 ? "Reminder sent to 1 person" : `Reminder sent to ${result.sent} people`,
      description: "Each email lists that person's missing weeks.",
      tone: "success",
    });
  };
  return (
    <Modal
      open
      onClose={onClose}
      title={`Remind ${countPeople(people.length)}?`}
      icon={Mail}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="solid" icon={Mail} onClick={send} busy={state.busy} busyLabel="Sending...">
            Send reminders
          </Button>
        </>
      }
    >
      <p className="m-0">
        Everyone {entityLabel ? `in ${entityLabel} ` : ""}with a missing week gets one email listing those weeks. The automatic
        reminder already goes out every Friday at 10 AM, Dhaka time.
      </p>
      <ul className="m-0 mt-3 flex list-none flex-col gap-1.5 p-0">
        {people.map((row) => (
          <li key={row.person.id} className="flex items-center justify-between gap-3 type-ui">
            <RoleName name={row.person.name} color={row.person.role.color} />
            <span className="bb-muted type-meta">{countWeeks(row.missingCount)}</span>
          </li>
        ))}
      </ul>
      {state.error && (
        <p className="m-0 mt-3 type-meta text-danger" role="alert">
          {state.error.message}
        </p>
      )}
    </Modal>
  );
}

function TeamLogBook() {
  const router = useRouter();
  const { can } = useViewer();
  const { entity } = useEntityFilter();
  const [range, setRange] = useStoredValue<Range>("bb.logbook.range", parseRange, "6");
  const [role, setRole] = useState(ALL_ROLES);
  const [query, setQuery] = useState("");
  const [reminding, setReminding] = useState(false);
  const weeksShown = range === "10" ? 10 : 6;

  const team = useResource(() => api.logBook.team({ entity, weeks: weeksShown }), [entity, weeksShown]);
  const data = team.status === "ready" ? team.data : null;
  const entityLabel = entity === "all" ? null : (ENTITY_FILTER_OPTIONS.find((o) => o.value === entity)?.label ?? null);

  const roleOptions = useMemo(() => {
    const names = new Map<string, string>();
    for (const row of data?.rows ?? []) names.set(row.person.role.id, row.person.role.name);
    return [
      { value: ALL_ROLES, label: "All roles" },
      ...[...names].sort((a, b) => a[1].localeCompare(b[1])).map(([value, label]) => ({ value, label })),
    ];
  }, [data]);

  const rows = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (data?.rows ?? []).filter(
      (row) => (role === ALL_ROLES || row.person.role.id === role) && (!q || row.person.name.toLowerCase().includes(q)),
    );
  }, [data, role, query]);

  const filtered = role !== ALL_ROLES || query.trim() !== "";
  const clearFilters = () => {
    setRole(ALL_ROLES);
    setQuery("");
  };

  const loadingWeeks = useMemo(
    () => recentLogWeeks(Date.now(), weeksShown).map((w) => ({ weekId: w.id, start: w.start.toISOString() })),
    [weeksShown],
  );
  const matrixWeeks = toMatrixWeeks(data?.weeks ?? loadingWeeks);
  const current = data ? logWeekFor(data.now) : null;
  const scope = `${entityLabel ?? "Everyone"} · last ${weeksShown} weeks`;

  const header = (
    <PageHeader
      title="Log Book grid"
      breadcrumbs={[{ label: "Log Book", href: routes.logBook }]}
      description="Who has logged each week. Weeks run Sunday to Thursday, Dhaka time; missing weeks show in red."
      actions={
        can("superadmin") ? (
          <Button icon={Mail} variant="secondary" onClick={() => setReminding(true)} disabled={!data || data.summary.peopleMissing === 0}>
            Remind people
          </Button>
        ) : undefined
      }
    />
  );

  if (team.status === "error") {
    return (
      <>
        {header}
        <PageError error={team.error} onRetry={team.reload} title="Could not load the Log Book grid" />
      </>
    );
  }

  const summary = data?.summary;
  return (
    <>
      {header}
      <section aria-label="This week" className="mb-6 grid grid-cols-1 gap-4 sm:grid-cols-3">
        <StatCard
          label="Submitted this week"
          icon={CircleCheck}
          tone="success"
          loading={!summary}
          value={summary?.submittedThisWeek ?? 0}
          of={`/ ${summary?.people ?? 0}`}
          progress={summary && summary.people ? (summary.submittedThisWeek / summary.people) * 100 : 0}
          comparison={current ? `Due ${formatShortDhakaDate(current.end)}, 11:59 PM Dhaka` : undefined}
        />
        <StatCard
          label="Filled in late"
          icon={AlarmClock}
          tone="attention"
          loading={!summary}
          value={summary?.lateThisWeek ?? 0}
          comparison="Missed weeks filled in this week"
        />
        <StatCard
          label="Missing"
          icon={CircleAlert}
          tone="danger"
          loading={!summary}
          value={summary?.peopleMissing ?? 0}
          of={summary?.peopleMissing === 1 ? "person" : "people"}
          comparison={summary ? `${countWeeks(summary.weeksMissing)} not logged in total` : undefined}
        />
      </section>

      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[minmax(0,1fr)_300px]">
        <Panel title="People by week" icon={Users} meta={scope}>
          <div className="mb-4 flex flex-wrap items-end gap-3">
            <SegmentedControl<Range> label="Weeks shown" value={range} onValueChange={setRange} options={RANGE_OPTIONS} />
            <Select
              label="Role"
              icon={ListFilter}
              value={role}
              onChange={(event) => setRole(event.target.value)}
              options={roleOptions}
              className="w-full min-w-0 sm:w-48"
            />
            <SearchField label="Search people" placeholder="Search people" value={query} onValueChange={setQuery} className="w-full min-w-0 sm:w-56" />
          </div>
          <Matrix
            label={`Log Book, ${scope}`}
            weeks={matrixWeeks}
            people={rows.map(toMatrixPerson)}
            status={data ? "ready" : "loading"}
            nameWidth="clamp(120px, 34vw, 190px)"
            onCellActivate={(person, week, state) => {
              if (state === "future" || state === "exempt") return;
              router.push(logBookHref({ personId: person.id, weekId: week.id }));
            }}
            empty={
              filtered ? (
                <EmptyState
                  icon={ListFilter}
                  title="No one matches these filters"
                  action={
                    <Button variant="secondary" onClick={clearFilters}>
                      Clear filters
                    </Button>
                  }
                >
                  Try another role or name.
                </EmptyState>
              ) : (
                <EmptyState
                  icon={Users}
                  title="No one to show yet"
                  action={
                    can("superadmin") ? (
                      <NextLink href={routes.people} className="bb-btn bb-btn--secondary">
                        <UserPlus className="bb-ico" aria-hidden />
                        Invite people
                      </NextLink>
                    ) : undefined
                  }
                >
                  {entityLabel ? `Nobody in ${entityLabel} writes a Log Book yet.` : "Nobody writes a Log Book yet."} People appear here
                  once they join.
                </EmptyState>
              )
            }
          />
          {data && rows.length > 0 && (
            <p className="bb-muted m-0 mt-3 type-meta">Choose a cell to open that person&apos;s log for the week. Arrow keys move, Enter opens.</p>
          )}
        </Panel>
        <MissingList rows={rows} status={data ? "ready" : "loading"} />
      </div>
      {reminding && data && <RemindDialog team={data} entityLabel={entityLabel} onClose={() => setReminding(false)} />}
    </>
  );
}

/**
 * Log Book grid (HANDOFF.md page 15). People by the last 6 or 10 weeks for
 * Admins and Superadmins, with this week's totals and missing weeks per person.
 */
function NoAccessTitled() {
  usePageTitle("Log Book grid", { breadcrumbs: [{ label: "Log Book", href: routes.logBook }] });
  return <NoAccess>Only Admins and Superadmins can see everyone&apos;s Log Book.</NoAccess>;
}

export default function TeamLogBookPage() {
  return (
    <RequireLevel level="admin" fallback={<NoAccessTitled />}>
      <TeamLogBook />
    </RequireLevel>
  );
}
