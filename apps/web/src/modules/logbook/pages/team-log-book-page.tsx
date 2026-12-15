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
  FilterChips,
  LoadingRegion,
  Matrix,
  MiniBars,
  MiniRanks,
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
import { PersonLink } from "@/shared/people/person-link";
import { api } from "@/shared/api/client";
import { useAction, useResource } from "@/shared/data/use-resource";
import { routes } from "@/shared/nav/routes";
import { useQueryParams } from "@/shared/nav/use-query-params";
import { useViewer } from "@/shared/session/viewer";
import { ENTITY_FILTER_OPTIONS, useEntityFilter } from "@/shell/entity-filter";
import { PageHeader, usePageTitle } from "@/shell/page-header";
import { Sheet } from "@/shell/sheet";
import { NoAccess, PageError, RequireLevel } from "@/shell/states";
import { useStoredValue } from "@/shell/storage";
import { ROW_LINK } from "@/modules/dashboards/components/pieces";
import { MissingWeekChips } from "../components/meta-chip";
import { logBookHref } from "../lib/hrefs";
import { matchesTeamFilter, parseTeamFilter, teamFilterStatusLabel } from "../lib/team-filter";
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
  return { id: row.person.id, name: row.person.name, roleColor: row.person.role.color, avatarUrl: row.person.avatarUrl, weeks: row.states };
}

/** The missing weeks among the weeks shown, oldest first. */
function missingShown(row: LogBookGridRow, weekIds: readonly string[]): string[] {
  return weekIds.filter((id) => row.states[id] === "missing");
}

/** People with missing weeks, most first, each linking to their oldest missing week. */
function MissingList({ rows, weekIds, status }: { rows: LogBookGridRow[]; weekIds: readonly string[]; status: "loading" | "ready" }) {
  const missing = rows
    .filter((r) => r.missingCount > 0)
    .sort((a, b) => b.missingCount - a.missingCount || a.person.name.localeCompare(b.person.name));
  return (
    <Panel
      title="Missing weeks"
      icon={CircleAlert}
      iconTone="danger"
      bodyClassName="standard:px-1.5 standard:py-1.5"
    >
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
        <ul className="m-0 flex list-none flex-col p-0" aria-label="People with missing weeks">
          {missing.map((row) => (
            <li key={row.person.id}>
              <NextLink
                href={logBookHref({ personId: row.person.id, weekId: row.oldestMissingWeekId ?? undefined })}
                className={`${ROW_LINK} bb-weekrow is-overdue`}
              >
                <Avatar name={row.person.name} color={row.person.role.color} src={row.person.avatarUrl} size="sm" />
                {/* Name and count on the first line; the missing weeks as chips below. */}
                <span className="flex min-w-0 flex-1 flex-col gap-1">
                  <span className="flex min-w-0 items-center justify-between gap-2">
                    <span className="bb-row__title type-ui truncate">
                      <RoleName name={row.person.name} color={row.person.role.color} className="font-semibold" />
                    </span>
                    <StatusTag status="missing" onPanel className="shrink-0">
                      {row.missingCount} missing
                    </StatusTag>
                  </span>
                  <MissingWeekChips weekIds={missingShown(row, weekIds)} total={row.missingCount} label={weekShortName} />                </span>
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

/** Sending email cannot be undone, so a side sheet asks first and names everyone it goes to. */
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
    <Sheet
      open
      onClose={onClose}
      title={`Remind ${countPeople(people.length)}?`}
      footer={
        <div className="flex flex-wrap items-center justify-end gap-2">
          <Button variant="secondary" onClick={onClose} data-autofocus>
            Cancel
          </Button>
          <Button variant="solid" icon={Mail} onClick={send} busy={state.busy} busyLabel="Sending...">
            Send reminders
          </Button>
        </div>
      }
    >
      <div className="flex flex-col gap-3 p-4">
      <dl className="bb-logfacts bb-logfacts--row">
        <div>
          <dt>People</dt>
          <dd>{people.length}</dd>
        </div>
        <div>
          <dt>Missing weeks</dt>
          <dd>{people.reduce((sum, r) => sum + r.missingCount, 0)}</dd>
        </div>
        <div>
          <dt>Auto reminder</dt>
          <dd>
            Fri <small>10 AM Dhaka</small>
          </dd>
        </div>
      </dl>
      <ul className="m-0 flex list-none flex-col p-0" aria-label={entityLabel ? `Reminders go to, in ${entityLabel}` : "Reminders go to"}>
        {people.map((row) => (
          <li key={row.person.id} className="bb-remindrow">
            <Avatar name={row.person.name} color={row.person.role.color} src={row.person.avatarUrl} size="sm" />
            <span className="flex min-w-0 flex-1 flex-col gap-1">
              <PersonLink person={row.person} colored className="truncate type-ui font-semibold" />
              <MissingWeekChips weekIds={missingShown(row, team.weeks.map((w) => w.weekId))} total={row.missingCount} label={weekShortName} />
            </span>
          </li>
        ))}
      </ul>      {state.error && (
        <p className="m-0 type-meta text-danger" role="alert">
          {state.error.message}
        </p>
      )}
      </div>
    </Sheet>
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
  // `?week=&status=` (the Dashboard's Log Book numbers) keeps its state in the address bar.
  const [params, updateParams] = useQueryParams();
  const teamFilter = parseTeamFilter(params);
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
      (row) =>
        (role === ALL_ROLES || row.person.role.id === role) &&
        (!q || row.person.name.toLowerCase().includes(q)) &&
        matchesTeamFilter(row, teamFilter, data?.currentWeekId ?? ""),
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps -- teamFilter is rebuilt from `params` each render.
  }, [data, role, query, params.toString()]);

  const filtered = role !== ALL_ROLES || query.trim() !== "" || teamFilter.status !== null;
  const clearStatusFilter = () => updateParams({ week: null, status: null });
  const clearFilters = () => {
    setRole(ALL_ROLES);
    setQuery("");
    clearStatusFilter();
  };
  const statusChip =
    teamFilter.status && data
      ? [{ id: "status", field: weekName(teamFilter.week || data.currentWeekId), value: teamFilterStatusLabel(teamFilter.status), icon: ListFilter }]
      : [];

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
  const perWeek = (data?.weeks ?? []).map((w) => {
    const states = (data?.rows ?? []).map((r) => r.states[w.weekId]).filter((s) => s && s !== "exempt" && s !== "future");
    return {
      id: w.weekId,
      label: weekShortName(w.weekId),
      counted: states.length,
      logged: states.filter((s) => s === "submitted" || s === "late").length,
      late: states.filter((s) => s === "late").length,
    };
  });
  const topMissing = (data?.rows ?? [])
    .filter((r) => r.missingCount > 0)
    .map((r) => ({ id: r.person.id, label: r.person.name.split(" ")[0] ?? r.person.name, value: r.missingCount }));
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
          comparison={current ? `Due ${formatShortDhakaDate(current.end)}, 11:59 PM Dhaka` : undefined}
          chart={
            perWeek.length > 0 ? (
              <MiniBars
                bars={perWeek.map((w) => ({ id: w.id, label: w.label, value: w.counted > 0 ? w.logged / w.counted : 0 }))}
                max={1}
                formatValue={(share) => `${Math.round(share * 100)}% logged`}
                highlight={perWeek.length - 1}
                label={`Logged per week: ${perWeek.map((w) => `${w.label} ${w.logged} of ${w.counted}`).join(", ")}`}
              />
            ) : null
          }
        />
        <StatCard
          label="Filled in late"
          icon={AlarmClock}
          tone="attention"
          loading={!summary}
          value={summary?.lateThisWeek ?? 0}
          comparison="Missed weeks filled in this week"
          chart={
            perWeek.length > 0 ? (
              <MiniBars
                bars={perWeek.map((w) => ({ id: w.id, label: w.label, value: w.late, tone: "attention" as const }))}
                highlight={perWeek.length - 1}
                label={`Filled in late per week: ${perWeek.map((w) => `${w.label} ${w.late}`).join(", ")}`}
              />
            ) : null
          }
        />
        <StatCard
          label="Missing"
          icon={CircleAlert}
          tone="danger"
          loading={!summary}
          value={summary?.peopleMissing ?? 0}
          of={summary?.peopleMissing === 1 ? "person" : "people"}
          comparison={summary ? `${countWeeks(summary.weeksMissing)} not logged in total` : undefined}
          chart={topMissing.length > 0 ? <MiniRanks rows={topMissing} tone="danger" label="Most missing weeks by person" /> : null}
        />
      </section>

      {/* Same split as the Dashboard: the side card takes one third, as wide as Team. */}
      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-3">
        <Panel className="lg:col-span-2" title="People by week" icon={Users} meta={scope}>
          <div className="bb-gridtools mb-4 grid grid-cols-1 gap-3 sm:flex sm:flex-wrap sm:items-end">
            {/* Same structure as Role and Search (a bb-field with its label), so the labels and controls line up. */}
            <div className="bb-field justify-self-start">
              <span className="bb-label" aria-hidden>
                Weeks
              </span>
              <SegmentedControl<Range> label="Weeks shown" size="sm" value={range} onValueChange={setRange} options={RANGE_OPTIONS} />
            </div>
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
          {statusChip.length > 0 ? (
            <FilterChips className="mb-4" filters={statusChip} onRemove={clearStatusFilter} label="Active Log Book filters" />
          ) : null}
          <Matrix
            label={`Log Book, ${scope}`}
            weeks={matrixWeeks}
            people={rows.map(toMatrixPerson)}
            status={data ? "ready" : "loading"}
            nameWidth="clamp(104px, 30vw, 190px)"
            renderName={(p) => <PersonLink person={{ id: p.id, name: p.name }} />}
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
            <p className="bb-gridhint m-0 mt-3">
              <span>Choose a cell to open that log</span>
              <span className="bb-gridhint__keys">
                <kbd className="bb-kbd">←</kbd>
                <kbd className="bb-kbd">↑</kbd>
                <kbd className="bb-kbd">↓</kbd>
                <kbd className="bb-kbd">→</kbd>
                <span>move</span>
                <kbd className="bb-kbd">Enter</kbd>
                <span>open</span>
              </span>
            </p>
          )}
        </Panel>
        <MissingList rows={rows} weekIds={(data?.weeks ?? []).map((w) => w.weekId)} status={data ? "ready" : "loading"} />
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
