"use client";

import { useMemo, useState, type ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ChevronRight, Mail, SearchX, Tag, Trash2, UserPlus, UserX, Users } from "lucide-react";
import type { Level, PeopleQuery, PersonAccount, PersonStatus } from "@big-brain/types";
import { formatRelative } from "@big-brain/shared";
import { Avatar, Button, EmptyState, FilterSheet, LoadingRegion, RoleBadge, RoleName, SearchField, Select, SkeletonItem, Table, cx, useToast, type TableColumn } from "@big-brain/ui";
import { api } from "@/shared/api/client";
import { useResource } from "@/shared/data/use-resource";
import { routes } from "@/shared/nav/routes";
import { parseEnumParam } from "@/shared/nav/query-filters";
import { useQueryParams } from "@/shared/nav/use-query-params";
import { useViewer } from "@/shared/session/viewer";
import { PageHeader } from "@/shell/page-header";
import { useEntityFilter } from "@/shell/entity-filter";
import { PageError, RequireLevel } from "@/shell/states";
import { ConfirmModal } from "../components/confirm-modal";
import { InviteModal } from "../components/invite-modal";
import { AccountStatusTag, EntityList, LevelLabel, TwoFactorTag } from "../components/person-badges";
import { LEVEL_LABEL, LEVELS, STATUS_LABEL } from "../lib/labels";

export default function PeoplePage() {
  return (
    <RequireLevel level="admin">
      <People />
    </RequireLevel>
  );
}

type Filters = Required<Pick<PeopleQuery, "roleId">> & { level: Level | ""; status: PersonStatus | "" };
const NO_FILTERS: Filters = { roleId: "", level: "", status: "" };

function plural(n: number, one: string, many: string): string {
  return `${n} ${n === 1 ? one : many}`;
}

function People() {
  const { can, viewer } = useViewer();
  const isSuperadmin = can("superadmin");
  const router = useRouter();
  const { toast } = useToast();
  const [search, setSearch] = useState("");
  // `?status=active|invited|deactivated` (the Dashboard's Team number links here) lives in the address.
  const [params, updateParams] = useQueryParams();
  const [filters, setFilters] = useState<Filters>(() => ({
    ...NO_FILTERS,
    status: parseEnumParam<PersonStatus | "">(params.get("status"), ["active", "invited", "deactivated"], ""),
  }));
  const [inviteOpen, setInviteOpen] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [bulkBusy, setBulkBusy] = useState(false);
  // Deleting asks first: the people to delete and how to clear the selection afterwards.
  const [deleting, setDeleting] = useState<{ rows: PersonAccount[]; clear: () => void } | null>(null);
  const [deleteProblem, setDeleteProblem] = useState<string | null>(null);
  const { entity } = useEntityFilter();

  const query: PeopleQuery = useMemo(
    () => ({
      q: search.trim() || undefined,
      roleId: filters.roleId || undefined,
      level: filters.level || undefined,
      entityId: entity === "all" ? undefined : entity,
      status: filters.status || undefined,
    }),
    [search, filters, entity],
  );
  // The toolbar's entity filter is not cleared here, so it does not count as a page filter.
  const filtered = Boolean(query.q || query.roleId || query.level || query.status);
  const people = useResource(() => api.people.accounts(query), [JSON.stringify(query)]);
  const roles = useResource(() => api.people.roles(), []);
  const roleList = roles.status === "ready" ? roles.data : [];

  const setFilter = <K extends keyof Filters>(key: K, value: Filters[K]) => {
    setFilters((f) => ({ ...f, [key]: value }));
    if (key === "status") updateParams({ status: value || null });
  };
  const clearFilters = () => {
    updateParams({ status: null });
    setFilters(NO_FILTERS);
    setSearch("");
  };

  const runBulk = async (rows: PersonAccount[], clear: () => void, kind: "deactivate" | "resend") => {
    setBulkBusy(true);
    const targets = kind === "resend" ? rows.filter((p) => p.status === "invited") : rows.filter((p) => p.status !== "deactivated" && p.id !== viewer.id);
    const done: PersonAccount[] = [];
    let failure: string | null = null;
    for (const person of targets) {
      try {
        done.push(kind === "resend" ? await api.people.resendInvite(person.id) : await api.people.deactivate(person.id));
      } catch (error) {
        failure = error instanceof Error ? error.message : "Something went wrong.";
      }
    }
    setBulkBusy(false);
    clear();
    people.reload();
    if (failure) toast({ tone: "danger", title: done.length > 0 ? `${done.length} done, some could not be changed` : "Could not change these accounts", description: failure });
    if (done.length === 0) return;
    if (kind === "resend") {
      toast({ title: `Invite sent again to ${plural(done.length, "person", "people")}` });
      return;
    }
    toast({
      title: `${plural(done.length, "account", "accounts")} deactivated`,
      description: "They are signed out everywhere. Their work stays.",
      onUndo: async () => {
        for (const person of done) await api.people.reactivate(person.id).catch(() => undefined);
        people.reload();
        toast({ title: `${plural(done.length, "account", "accounts")} reactivated` });
      },
    });
  };

  const runDelete = async () => {
    if (!deleting) return;
    setBulkBusy(true);
    setDeleteProblem(null);
    let done = 0;
    let failure: string | null = null;
    for (const person of deleting.rows) {
      try {
        await api.people.deletePerson(person.id);
        done += 1;
      } catch (error) {
        failure = error instanceof Error ? error.message : "Something went wrong.";
      }
    }
    setBulkBusy(false);
    people.reload();
    if (done > 0) {
      deleting.clear();
      toast({ title: `${plural(done, "account", "accounts")} deleted`, description: "Their work stays, and now shows as Deleted user." });
    }
    if (failure) setDeleteProblem(done > 0 ? `${done} deleted. ${failure}` : failure);
    else setDeleting(null);
  };

  const columns: TableColumn<PersonAccount>[] = [
    {
      id: "name",
      header: "Name",
      sortValue: (p) => p.name.toLowerCase(),
      cell: (p) => (
        <span className="flex min-w-48 items-center gap-2.5">
          <Avatar name={p.name} color={p.role.color} src={p.avatarUrl} size="sm" />
          <span className="flex min-w-0 flex-col">
            <Link href={routes.person(p.id)} className="truncate no-underline hover:underline focus-visible:shadow-focus" tabIndex={-1}>
              <RoleName name={p.name} color={p.role.color} />
            </Link>
            <span className="type-meta truncate text-text-muted">{p.email}</span>
          </span>
        </span>
      ),
    },
    {
      id: "role",
      header: "Role and level",
      sortValue: (p) => `${2 - LEVELS.indexOf(p.level)} ${p.role.name.toLowerCase()}`,
      cell: (p) => (
        <span className="flex flex-col items-start gap-1">
          <RoleBadge role={p.role} level={p.level} />
          <LevelLabel level={p.level} className="type-meta text-text-muted" />
        </span>
      ),
    },
    { id: "entities", header: "Entities", cell: (p) => <EntityList ids={p.entityIds} className="flex-col items-start" /> },
    { id: "status", header: "Status", sortValue: (p) => p.status, cell: (p) => <AccountStatusTag status={p.status} /> },
    { id: "twofa", header: "2FA", sortValue: (p) => Number(p.twoFactorEnabled), cell: (p) => <TwoFactorTag enabled={p.twoFactorEnabled} level={p.level} /> },
    {
      id: "active",
      header: "Last active",
      sortValue: (p) => (p.lastActiveAt ? Date.parse(p.lastActiveAt) : 0),
      firstSortDirection: "descending",
      cell: (p) => <span className="whitespace-nowrap text-text-muted">{p.lastActiveAt ? formatRelative(p.lastActiveAt) : "Never signed in"}</span>,
    },
  ];

  const count = people.status === "ready" ? people.data.length : null;
  const countText = count === null ? "" : filtered ? `${plural(count, "person matches", "people match")} these filters` : plural(count, "person", "people");
  const emptyState =
          filtered ? (
            <EmptyState
              icon={SearchX}
              title="No people match these filters"
              action={
                <Button variant="secondary" onClick={clearFilters}>
                  Clear filters
                </Button>
              }
            >
              Try another search or fewer filters.
            </EmptyState>
          ) : (
            <EmptyState
              icon={Users}
              title="No people yet"
              action={
                isSuperadmin ? (
                  <Button icon={UserPlus} onClick={() => setInviteOpen(true)}>
                    Invite person
                  </Button>
                ) : undefined
              }
            >
              {isSuperadmin ? "Invite the first person. They get an email to finish setup." : "People appear here once a Superadmin invites them."}
            </EmptyState>
          );

  const filterFields = (
    <>
        <Select
          label="Role"
          value={filters.roleId}
          onChange={(e) => setFilter("roleId", e.currentTarget.value)}
          options={[{ value: "", label: "All roles" }, ...roleList.map((r) => ({ value: r.id, label: r.name }))]}
        />
        <Select
          label="Level"
          value={filters.level}
          onChange={(e) => setFilter("level", e.currentTarget.value as Filters["level"])}
          options={[{ value: "", label: "All levels" }, ...LEVELS.map((l) => ({ value: l, label: LEVEL_LABEL[l] }))]}
        />
        <Select
          label="Status"
          value={filters.status}
          onChange={(e) => setFilter("status", e.currentTarget.value as Filters["status"])}
          options={[{ value: "", label: "Any status" }, ...(["active", "invited", "deactivated"] as const).map((s) => ({ value: s, label: STATUS_LABEL[s] }))]}
        />
    </>
  );

  return (
    <>
      <PageHeader
        title="People"
        description={
          isSuperadmin
            ? "Everyone at Company and Lab. Invite people, set roles and levels, and manage sign-in."
            : "Everyone at Company and Lab. Only Superadmins can invite people or change accounts."
        }
        actions={
          isSuperadmin ? (
            <>
              <Link href={routes.roles} className="bb-btn bb-btn--secondary">
                <Tag className="bb-ico" aria-hidden />
                Roles
              </Link>
              <Button variant="solid" icon={UserPlus} onClick={() => setInviteOpen(true)}>
                Invite person
              </Button>
            </>
          ) : null
        }
      />

      <div role="search" aria-label="Filter people" className="mb-4 grid grid-cols-2 items-end gap-3 md:grid-cols-[minmax(0,2fr)_repeat(3,minmax(0,1fr))]">
        <div className="col-span-2 flex items-end gap-2 md:col-span-1 md:block">
          <div className="flex min-w-0 flex-1 flex-col gap-1.5">
            <label htmlFor="people-search" className="bb-label">
            Search
          </label>
          <SearchField id="people-search" label="Search people" placeholder="Name, email or title" value={search} onValueChange={setSearch} className="w-full" />
          </div>
          <FilterSheet className="md:hidden" activeCount={[filters.roleId, filters.level, filters.status].filter(Boolean).length} onClear={clearFilters}>
            <div className="flex flex-col gap-3">{filterFields}</div>
          </FilterSheet>
        </div>
        <div className="hidden md:contents">{filterFields}</div>
      </div>

      {/* Standard from 768px: the count and Clear filters sit in the table card's head instead (as on the Audit log). */}
      <div className="mb-2 flex min-h-6 items-center justify-between gap-3 standard:md:hidden">
        <p className="bb-muted type-meta m-0" aria-live="polite">
          {countText}
        </p>
        {filtered ? (
          <Button size="sm" variant="ghost" onClick={clearFilters}>
            Clear filters
          </Button>
        ) : null}
      </div>

      <PeopleCards
        className="md:hidden"
        countText={countText}
        status={people.status}
        rows={people.status === "ready" ? people.data : []}
        error={people.status === "error" ? <PageError error={people.error} onRetry={people.reload} title="Could not load people" /> : null}
        empty={emptyState}
      />
      <Table
        className="max-md:hidden"
        caption="People"
        title="People"
        titleMeta={countText || undefined}
        titleActions={
          filtered ? (
            <Button size="sm" variant="ghost" onClick={clearFilters}>
              Clear filters
            </Button>
          ) : undefined
        }
        columns={columns}
        rows={people.status === "ready" ? people.data : []}
        getRowId={(p) => p.id}
        getRowLabel={(p) => p.name}
        status={people.status}
        loadingRows={8}
        defaultSort={{ columnId: "name", direction: "ascending" }}
        onRowClick={(p) => router.push(routes.person(p.id))}
        selectable={isSuperadmin}
        selectedIds={selected}
        onSelectionChange={setSelected}
        bulkActions={(rows, clear) => (
          <>
            {rows.some((p) => p.status === "invited") ? (
              <Button size="sm" variant="secondary" icon={Mail} busy={bulkBusy} onClick={() => void runBulk(rows, clear, "resend")}>
                Resend invite
              </Button>
            ) : null}
            {rows.some((p) => p.status !== "deactivated" && p.id !== viewer.id) ? (
              <Button size="sm" variant="danger" icon={UserX} busy={bulkBusy} onClick={() => void runBulk(rows, clear, "deactivate")}>
                Deactivate
              </Button>
            ) : null}
            {rows.some((p) => p.id !== viewer.id) ? (
              <Button
                size="sm"
                variant="danger"
                icon={Trash2}
                busy={bulkBusy}
                onClick={() => {
                  setDeleteProblem(null);
                  setDeleting({ rows: rows.filter((p) => p.id !== viewer.id), clear });
                }}
              >
                Delete
              </Button>
            ) : null}
          </>
        )}
        error={people.status === "error" ? <PageError error={people.error} onRetry={people.reload} title="Could not load people" /> : null}
        empty={emptyState}
      />

      <ConfirmModal
        open={deleting !== null}
        onClose={() => setDeleting(null)}
        icon={Trash2}
        title={deleting && deleting.rows.length === 1 ? `Delete ${deleting.rows[0]?.name}?` : `Delete ${deleting?.rows.length ?? 0} people?`}
        confirmLabel="Delete"
        danger
        busy={bulkBusy}
        busyLabel="Deleting..."
        error={deleteProblem}
        onConfirm={() => void runDelete()}
      >
        They are signed out everywhere and leave every channel, and their name, email, phone and photo are erased. Their cards, expenses, Log Book weeks, messages and history stay, and show as Deleted user. This cannot be undone.
      </ConfirmModal>
      {isSuperadmin ? (
        <InviteModal
          open={inviteOpen}
          roles={roleList}
          onClose={() => setInviteOpen(false)}
          onInvited={(person) => {
            setInviteOpen(false);
            people.reload();
            toast({
              title: `Invite sent to ${person.email}`,
              description: `${person.name} can finish setup from the email.`,
              onUndo: async () => {
                try {
                  await api.people.revokeInvite(person.id);
                  toast({ title: "Invite withdrawn" });
                } catch (error) {
                  toast({ tone: "danger", title: "Could not withdraw the invite", description: error instanceof Error ? error.message : undefined });
                }
                people.reload();
              },
            });
          }}
        />
      ) : null}
    </>
  );
}

/** Phones: one row per person with the facts that matter most; the person's page has the rest. */
function PeopleCards({
  rows,
  status,
  error,
  empty,
  className,
  countText,
}: {
  countText?: string;
  rows: PersonAccount[];
  status: "loading" | "error" | "ready";
  error: ReactNode;
  empty: ReactNode;
  className?: string;
}) {
  if (status === "loading") {
    return (
      <LoadingRegion label="Loading people" className={cx("flex flex-col gap-4 rounded-card border border-separator bg-surface p-4", className)}>
        {[0, 1, 2, 3, 4].map((i) => (
          <SkeletonItem key={i} leading="avatar" />
        ))}
      </LoadingRegion>
    );
  }
  if (status === "error") return <div className={className}>{error}</div>;
  if (rows.length === 0) return <div className={cx("rounded-card border border-separator bg-surface", className)}>{empty}</div>;
  return (
    <div className={cx("bb-tablecard bb-cut", className)}>
      <div className="bb-panel__head bb-tablecard__head" aria-hidden>
        <span>
          <span className="bb-label block">People</span>
        </span>
        {countText ? (
          <span>
            <span className="bb-panel__meta">{countText}</span>
          </span>
        ) : null}
      </div>
      <div className="bb-tablecard__title fui:hidden">
        <span className="bb-tablecard__name">
          <h2 className="bb-tablecard__heading">People</h2>
          {countText ? <span className="bb-tablecard__meta">{countText}</span> : null}
        </span>
      </div>
    <ul aria-label="People" className="m-0 flex list-none flex-col p-0">
      {rows.map((p) => (
        <li key={p.id} className="border-separator not-first:border-t">
          <Link href={routes.person(p.id)} className="flex min-h-14 items-center gap-3 px-4 py-3 text-text no-underline hover:bg-surface-raised focus-visible:shadow-focus">
            <Avatar name={p.name} color={p.role.color} src={p.avatarUrl} size="sm" />
            <span className="flex min-w-0 flex-1 flex-col gap-1">
              <RoleName name={p.name} color={p.role.color} className="truncate" />
              <span className="flex flex-wrap items-center gap-1.5">
                <RoleBadge role={p.role} level={p.level} />
                {p.status !== "active" ? <AccountStatusTag status={p.status} /> : null}
                {!p.twoFactorEnabled && p.level !== "member" ? <TwoFactorTag enabled={false} level={p.level} /> : null}
              </span>
            </span>
            <ChevronRight className="bb-ico text-text-muted" aria-hidden />
          </Link>
        </li>
      ))}
    </ul>
    </div>
  );
}
