"use client";

import { useState, type ReactNode } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { AtSign, BookOpen, Building2, CalendarCheck, Clock, FlaskConical, History, KeyRound, LogOut, Mail, Monitor, RotateCcw, Shield, ShieldCheck, User, UserX } from "lucide-react";
import { ApiError } from "@big-brain/api-client";
import type { AccountSession, AuditEntry, EntityId, Level, LogBookWeekSummary, Page, PersonAccount, RoleSummary } from "@big-brain/types";
import { formatDate, formatDateTime, formatRelative } from "@big-brain/shared";
import {
  Alert,
  Avatar,
  Button,
  EmptyState,
  LoadingRegion,
  MiniBars,
  Panel,
  RoleBadge,
  RoleName,
  Select,
  Skeleton,
  SkeletonItem,
  SkeletonText,
  StatCard,
  StatusTag,
  cx,
  useToast,
} from "@big-brain/ui";
import { api } from "@/shared/api/client";
import { useAction, useResource, type ResourceResult } from "@/shared/data/use-resource";
import { routes } from "@/shared/nav/routes";
import { useViewer } from "@/shared/session/viewer";
import { PageHeader, usePageTitle } from "@/shell/page-header";
import { PageError, RequireLevel } from "@/shell/states";
import { AuditActionLabel } from "@/modules/audit/components/audit-parts";
import { ROW_LINK, ViewAllFoot, ViewAllLink } from "@/modules/dashboards/components/pieces";
import { MetaChip } from "@/modules/logbook/components/meta-chip";
import { weekShortName } from "@/modules/logbook/lib/week-format";
import { ConfirmModal } from "../components/confirm-modal";
import { AccountStatusTag, EntityList, LevelLabel, TwoFactorTag } from "../components/person-badges";
import { SessionList, sessionName } from "../components/session-list";
import { LEVEL_LABEL, LEVELS, STATUS_LABEL, entityWords, needsTwoFactor, shortName } from "../lib/labels";

export default function PersonPage() {
  return (
    <RequireLevel level="admin">
      <Person />
    </RequireLevel>
  );
}

const EMPTY_PAGE: Page<AuditEntry> = { items: [], nextCursor: null, total: 0 };

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : "Something went wrong. Try again in a moment.";
}

function Person() {
  const id = useSearchParams().get("id") ?? "";
  const { can, viewer, reload: reloadViewer } = useViewer();
  const isSuperadmin = can("superadmin");
  const account = useResource(
    () => (id ? api.people.account(id) : Promise.reject(new ApiError("not_found", "No person was chosen. Open someone from the People list.", 404))),
    [id],
  );
  const roles = useResource(() => (isSuperadmin ? api.people.roles() : Promise.resolve<RoleSummary[]>([])), [isSuperadmin]);
  const sessions = useResource(() => (isSuperadmin && id ? api.people.sessions(id) : Promise.resolve<AccountSession[]>([])), [id, isSuperadmin]);
  const activity = useResource(() => (isSuperadmin && id ? api.audit.list({ personId: id, limit: 8 }) : Promise.resolve(EMPTY_PAGE)), [id, isSuperadmin]);
  const weeks = useResource(() => (id ? api.logBook.weeks({ personId: id, count: 10 }) : Promise.resolve<LogBookWeekSummary[]>([])), [id]);

  if (account.status === "loading") return <PersonSkeleton />;
  if (account.status === "error") return <PersonError error={account.error} onRetry={account.reload} />;

  const person = account.data;
  const isSelf = person.id === viewer.id;
  /** After any change: show the new account, and refresh what the change touched. */
  const changed = (next: PersonAccount) => {
    account.setData(next);
    activity.reload();
    sessions.reload();
    if (next.id === viewer.id) reloadViewer();
  };

  return (
    <>
      <PageHeader
        title={person.name}
        breadcrumbs={[{ label: "People", href: routes.people }]}
        description={person.title ?? person.role.name}
      />
      <StatusBanner person={person} canAct={isSuperadmin && !isSelf} onChanged={changed} />
      <div className="flex flex-col gap-5">
        <Summary person={person} sessions={isSuperadmin ? sessions : null} weeks={weeks} />
        {/* Same split as the Dashboard: the side column takes one third. Each card keeps its own height. */}
        <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-3">
          <div className="flex min-w-0 flex-col gap-5 lg:col-span-2">
            <ProfilePanel person={person} />
            <AccessPanel person={person} roles={roles.status === "ready" ? roles.data : []} canEdit={isSuperadmin} onChanged={changed} />
            {isSuperadmin ? <SessionsPanel person={person} isSelf={isSelf} sessions={sessions} onChanged={() => { sessions.reload(); activity.reload(); }} /> : null}
          </div>
          <div className="flex min-w-0 flex-col gap-5">
            {isSuperadmin ? <ActionsPanel person={person} isSelf={isSelf} onChanged={changed} onAudited={activity.reload} /> : null}
            {isSuperadmin ? <ActivityPanel activity={activity} /> : null}
            {!isSuperadmin ? (
              <Alert tone="info" title="View only">
                Only Superadmins can change roles, levels or accounts.
              </Alert>
            ) : null}
          </div>
        </div>
      </div>
    </>
  );
}

const WEEK_TONE = { submitted: "success", late: "attention", missing: "danger", draft: "muted" } as const;

/** The KPI row, as on the Dashboard and Finance: account, last active and the Log Book, each with facts or a small chart. */
function Summary({
  person,
  sessions,
  weeks,
}: {
  person: PersonAccount;
  sessions: ResourceResult<AccountSession[]> | null;
  weeks: ResourceResult<LogBookWeekSummary[]>;
}) {
  const first = shortName(person.name);
  const list = sessions?.status === "ready" ? sessions.data : [];
  const latest = [...list].sort((a, b) => Date.parse(b.lastActiveAt) - Date.parse(a.lastActiveAt))[0];
  const phones = list.filter((s) => s.device !== "desktop").length;
  const history = weeks.status === "ready" ? [...weeks.data].reverse().filter((w) => w.status !== "exempt") : [];
  const counted = history.filter((w) => w.status !== "draft");
  const onTime = counted.filter((w) => w.status === "submitted").length;
  const missing = counted.filter((w) => w.status === "missing").length;
  const late = counted.filter((w) => w.status === "late").length;

  return (
    <section aria-label="Summary" className="grid grid-cols-1 items-stretch gap-3 sm:grid-cols-2 sm:gap-4 lg:grid-cols-3 [&>*]:min-w-0">
      <StatCard
        className="bb-stat--stack"
        label="Account"
        icon={User}
        tone={person.status === "active" ? "success" : person.status === "invited" ? "attention" : "muted"}
        value={STATUS_LABEL[person.status]}
        footer={
          <span className="bb-muted">
            {person.status === "invited" ? `Invited ${formatDate(person.invitedAt ?? person.joinedAt)}` : `Joined ${formatDate(person.joinedAt)}`}
          </span>
        }
        chart={
          <dl className="bb-statfacts">
            <div>
              <dt>Two-step sign-in</dt>
              <dd>
                <TwoFactorTag enabled={person.twoFactorEnabled} level={person.level} onPanel />
              </dd>
            </div>
            <div>
              <dt>Level</dt>
              <dd>
                <LevelLabel level={person.level} />
              </dd>
            </div>
            <div>
              <dt>Entities</dt>
              <dd>
                <EntityList ids={person.entityIds} />
              </dd>
            </div>
          </dl>
        }
      />
      <StatCard
        className="bb-stat--stack"
        label="Last active"
        icon={Clock}
        tone={person.lastActiveAt ? "accent" : "muted"}
        value={person.lastActiveAt ? formatRelative(person.lastActiveAt) : "Never"}
        footer={<span className="bb-muted">{person.lastActiveAt ? formatDateTime(person.lastActiveAt) : `${first} has not signed in yet`}</span>}
        chart={
          <dl className="bb-statfacts">
            <div>
              <dt>Signed-in devices</dt>
              <dd>{person.sessionCount}</dd>
            </div>
            {sessions ? (
              <>
                <div>
                  <dt>Devices</dt>
                  <dd>
                    {list.length - phones} <small>{list.length - phones === 1 ? "computer" : "computers"}</small> {phones} <small>{phones === 1 ? "phone" : "phones"}</small>
                  </dd>
                </div>
                <div>
                  <dt>Latest place</dt>
                  <dd>{latest ? latest.city : "-"}</dd>
                </div>
              </>
            ) : null}
          </dl>
        }
      />
      {person.logBookExempt ? (
        <StatCard
          className="bb-stat--stack"
          label="Log Book"
          icon={BookOpen}
          tone="muted"
          value="Exempt"
          footer={<span className="bb-muted">The CEO does not write a weekly log</span>}
        />
      ) : (
        <StatCard
          className="bb-stat--stack"
          label="Log Book"
          icon={BookOpen}
          tone={missing > 0 ? "danger" : late > 0 ? "attention" : "success"}
          href={routes.logBookPerson(person.id)}
          loading={weeks.status === "loading"}
          value={onTime}
          of={`/ ${counted.length} on time`}
          footer={
            missing > 0 || late > 0 ? (
              <span className="contents">
                {missing > 0 ? <StatusTag status="missing">{missing} missing</StatusTag> : null}
                {late > 0 ? <StatusTag status="late">{late} late</StatusTag> : null}
              </span>
            ) : (
              <span className="bb-muted">Every week on time</span>
            )
          }
          chart={
            history.length > 0 ? (
              <MiniBars
                bars={history.map((w) => ({
                  id: w.weekId,
                  label: weekShortName(w.weekId),
                  value: w.status === "draft" ? 0.4 : 1,
                  tone: WEEK_TONE[w.status as keyof typeof WEEK_TONE] ?? "muted",
                }))}
                max={1}
                highlight={history.length - 1}
                label={`Log Book, last ${history.length} weeks: ${history.map((w) => `${weekShortName(w.weekId)} ${w.status}`).join(", ")}`}
              />
            ) : null
          }
        />
      )}
    </section>
  );
}

function PersonError({ error, onRetry }: { error: ApiError; onRetry: () => void }) {
  return (
    <>
      <PageHeader title="Person" breadcrumbs={[{ label: "People", href: routes.people }]} />
      <PageError error={error} onRetry={onRetry} title={error.code === "not_found" ? "We could not find that person" : "Could not load this person"} />
    </>
  );
}

function PersonSkeleton() {
  usePageTitle("Person", { breadcrumbs: [{ label: "People", href: routes.people }] });
  return (
    <LoadingRegion label="Loading this person" className="flex flex-col gap-5">
      <div className="flex flex-col gap-3">
        <Skeleton width={240} height={28} />
        <Skeleton width="35%" />
      </div>
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,360px)]">
        <div className="flex flex-col gap-5">
          <div className="flex items-center gap-4 rounded-card border border-separator bg-surface p-5">
            <Skeleton shape="avatar" width={56} />
            <SkeletonText lines={["40%", "60%"]} className="flex-1" />
          </div>
          <div className="flex flex-col gap-4 rounded-card border border-separator bg-surface p-5">
            <SkeletonText lines={["25%"]} />
            <SkeletonItem />
            <SkeletonItem />
          </div>
        </div>
        <div className="flex flex-col gap-4 rounded-card border border-separator bg-surface p-5">
          <SkeletonText lines={["30%"]} />
          <SkeletonItem />
          <SkeletonItem />
          <SkeletonItem />
        </div>
      </div>
    </LoadingRegion>
  );
}

function ProfilePanel({ person }: { person: PersonAccount }) {
  const joinedLabel = person.status === "invited" ? "Invited" : "Joined";
  const joinedAt = person.status === "invited" ? (person.invitedAt ?? person.joinedAt) : person.joinedAt;
  return (
    <Panel title="Profile" icon={User}>
      {/* A large photo beside the name and contact details, so the card has no empty block. */}
      <div className="bb-profile">
        <span className="bb-profile__photo">
          <Avatar name={person.name} color={person.role.color} src={person.avatarUrl} size="lg" />
        </span>
        <div className="bb-profile__main">
          <div className="flex min-w-0 flex-col gap-1.5">
            <RoleName name={person.name} color={person.role.color} className="bb-profile__name" />
            <span className="flex flex-wrap items-center gap-1.5">
              <RoleBadge role={person.role} level={person.level} />
              <AccountStatusTag status={person.status} onPanel />
              {person.title && person.title !== person.role.name ? <MetaChip>{person.title}</MetaChip> : null}
            </span>
          </div>
          <dl className="bb-profile__facts">
            <div>
              <dt>
                <AtSign className="bb-ico" aria-hidden />
                Email
              </dt>
              <dd>
                <a className="bb-link" href={`mailto:${person.email}`}>
                  {person.email}
                </a>
              </dd>
            </div>
            <div>
              <dt>
                <User className="bb-ico" aria-hidden />
                Phone
              </dt>
              <dd>{person.phone ?? <span className="text-text-muted">Not added</span>}</dd>
            </div>
            <div>
              <dt>
                <CalendarCheck className="bb-ico" aria-hidden />
                {joinedLabel}
              </dt>
              <dd>{formatDate(joinedAt)}</dd>
            </div>
          </dl>
        </div>
      </div>
    </Panel>
  );
}
function StatusBanner({ person, canAct, onChanged }: { person: PersonAccount; canAct: boolean; onChanged: (p: PersonAccount) => void }) {
  const { toast } = useToast();
  const [reactivate, reactivating] = useAction(() => api.people.reactivate(person.id));
  const [resend, resending] = useAction(() => api.people.resendInvite(person.id));
  const first = shortName(person.name);

  if (person.status === "deactivated") {
    return (
      <Alert
        tone="attention"
        icon={UserX}
        title="This account is deactivated"
        className="mb-5"
        actions={
          canAct ? (
            <Button
              size="sm"
              icon={RotateCcw}
              busy={reactivating.busy}
              busyLabel="Reactivating..."
              onClick={async () => {
                const next = await reactivate();
                if (next) {
                  onChanged(next);
                  toast({ title: `${first} can sign in again` });
                }
              }}
            >
              Reactivate
            </Button>
          ) : undefined
        }
      >
        {first} cannot sign in{person.deactivatedAt ? ` since ${formatDate(person.deactivatedAt)}` : ""}. Their cards, logs, messages and documents stay.
        {reactivating.error ? ` ${reactivating.error.message}` : ""}
      </Alert>
    );
  }
  if (person.status === "invited") {
    return (
      <Alert
        tone="info"
        icon={Mail}
        title="Invite not accepted yet"
        className="mb-5"
        actions={
          canAct ? (
            <Button
              size="sm"
              icon={Mail}
              busy={resending.busy}
              busyLabel="Sending..."
              onClick={async () => {
                const next = await resend();
                if (next) {
                  onChanged(next);
                  toast({ title: `Invite sent again to ${person.email}` });
                }
              }}
            >
              Resend invite
            </Button>
          ) : undefined
        }
      >
        Sent {formatDate(person.invitedAt ?? person.joinedAt)}. The setup link in the email works once.
        {resending.error ? ` ${resending.error.message}` : ""}
      </Alert>
    );
  }
  return null;
}

function AccessPanel({ person, roles, canEdit, onChanged }: { person: PersonAccount; roles: RoleSummary[]; canEdit: boolean; onChanged: (p: PersonAccount) => void }) {
  const { toast } = useToast();
  const first = shortName(person.name);
  const [setRole, roleState] = useAction((roleId: string) => api.people.setRole(person.id, roleId));
  const [setLevel, levelState] = useAction((level: Level) => api.people.setLevel(person.id, level));
  const [setEntities, entityState] = useAction((ids: EntityId[]) => api.people.setEntities(person.id, ids));

  if (!canEdit) {
    return (
      <Panel title="Role and access" icon={ShieldCheck}>
        <dl className="bb-logfacts">
          <div>
            <dt>Role</dt>
            <dd>
              <RoleBadge role={person.role} level={person.level} />
            </dd>
          </div>
          <div>
            <dt>Level</dt>
            <dd>
              <LevelLabel level={person.level} />
            </dd>
          </div>
          <div>
            <dt>Entities</dt>
            <dd>
              <EntityList ids={person.entityIds} />
            </dd>
          </div>
        </dl>
      </Panel>
    );
  }

  const undo = (run: () => Promise<PersonAccount>) => async () => {
    try {
      onChanged(await run());
    } catch (error) {
      toast({ tone: "danger", title: "Could not undo", description: errorMessage(error) });
    }
  };

  const changeRole = async (roleId: string) => {
    const before = person.role;
    const next = await setRole(roleId);
    if (!next) return;
    onChanged(next);
    toast({
      title: `Role changed to ${next.role.name}`,
      onUndo: undo(() => api.people.setRole(person.id, before.id)),
    });
  };

  const changeLevel = async (level: Level) => {
    const before = person.level;
    const next = await setLevel(level);
    if (!next) return;
    onChanged(next);
    toast({
      title: `${first} is now ${LEVEL_LABEL[level] === "Admin" ? "an Admin" : `a ${LEVEL_LABEL[level]}`}`,
      description: needsTwoFactor(level) && !next.twoFactorEnabled ? `${first} must set up 2FA at next sign-in.` : undefined,
      onUndo: undo(() => api.people.setLevel(person.id, before)),
    });
  };

  const toggleEntity = async (entity: EntityId, on: boolean) => {
    const before = person.entityIds;
    const ids = on ? [...before, entity] : before.filter((e) => e !== entity);
    const next = await setEntities(ids);
    if (!next) return;
    onChanged(next);
    toast({
      title: `${first} now belongs to ${entityWords(next.entityIds)}`,
      onUndo: undo(() => api.people.setEntities(person.id, before)),
    });
  };

  const levelWarning =
    needsTwoFactor(person.level) && !person.twoFactorEnabled ? `${LEVEL_LABEL[person.level]}s must use 2FA. ${first} will be asked to set it up at next sign-in.` : undefined;
  const roleOptions = roles.length > 0 ? roles.map((r) => ({ value: r.id, label: r.name })) : [{ value: person.role.id, label: person.role.name }];
  const onlyEntity = person.entityIds.length === 1 ? person.entityIds[0] : undefined;

  return (
    <Panel title="Role and access" icon={ShieldCheck} meta="Changes apply at once">
      <div className="flex flex-col gap-5">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Select
            label="Role"
            value={person.role.id}
            options={roleOptions}
            disabled={roleState.busy}
            onChange={(e) => void changeRole(e.currentTarget.value)}
            error={roleState.error?.message}
            hint="Their job title and the colour of their name."
          />
          <Select
            label="Permission level"
            value={person.level}
            options={LEVELS.map((l) => ({ value: l, label: LEVEL_LABEL[l] }))}
            disabled={levelState.busy}
            onChange={(e) => void changeLevel(e.currentTarget.value as Level)}
            error={levelState.error?.message}
            warning={levelState.error ? undefined : levelWarning}
            hint="Admin and Superadmin must sign in with 2FA."
          />
        </div>
        <fieldset className="m-0 flex flex-col gap-2 border-0 p-0">
          <legend className="bb-label mb-2.5 p-0">Entities</legend>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2" role="group" aria-label="Entities">
            {(
              [
                ["solutions", "Solutions", Building2, "var(--chart-2)"],
                ["lab", "Lab", FlaskConical, "var(--chart-4)"],
              ] as const
            ).map(([entity, word, Icon, colour]) => {
              const on = person.entityIds.includes(entity);
              const locked = onlyEntity === entity;
              return (
                <button
                  key={entity}
                  type="button"
                  role="checkbox"
                  aria-checked={on}
                  aria-disabled={locked || entityState.busy || undefined}
                  title={locked ? "Everyone needs at least one entity" : undefined}
                  className={cx("bb-entitytile", on && "is-on", locked && "is-locked")}
                  style={{ ["--ent" as string]: colour }}
                  onClick={() => {
                    if (!locked && !entityState.busy) void toggleEntity(entity, !on);
                  }}
                >
                  <span className="bb-entitytile__swatch" aria-hidden>
                    <Icon className="bb-ico" aria-hidden />
                  </span>
                  <span className="bb-entitytile__name">{word}</span>
                  {locked ? <span className="bb-entitytile__note">Required</span> : null}
                  <span className="bb-entitytile__check" aria-hidden />
                </button>
              );
            })}
          </div>          <p className="bb-muted type-meta m-0">
            {entityState.error ? entityState.error.message : "At least one. Decides which projects, finance and documents they see."}
          </p>
        </fieldset>
      </div>
    </Panel>
  );
}

function SessionsPanel({
  person,
  isSelf,
  sessions,
  onChanged,
}: {
  person: PersonAccount;
  isSelf: boolean;
  sessions: ResourceResult<AccountSession[]>;
  onChanged: () => void;
}) {
  const { toast } = useToast();
  const first = shortName(person.name);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [revokeAll, revokeAllState] = useAction(() => api.people.revokeAllSessions(person.id));
  const list = sessions.status === "ready" ? sessions.data : [];

  const revoke = async (session: AccountSession) => {
    setBusyId(session.id);
    try {
      await api.people.revokeSession(session.id);
      toast({ title: `Signed out ${sessionName(session)}`, description: `${first} must sign in again on that device.` });
      onChanged();
    } catch (error) {
      toast({ tone: "danger", title: "Could not sign out that session", description: errorMessage(error) });
    } finally {
      setBusyId(null);
    }
  };

  return (
    <Panel
      title="Sessions"
      icon={Monitor}
      meta={sessions.status === "ready" ? `${list.length} active` : undefined}
      actions={
        !isSelf && list.length > 0 ? (
          <Button size="sm" variant="secondary" icon={LogOut} onClick={() => setConfirmOpen(true)} className="max-sm:hidden">
            Sign out everywhere
          </Button>
        ) : undefined
      }
    >
      {sessions.status === "loading" ? (
        <LoadingRegion label="Loading sessions" className="flex flex-col gap-4 py-2">
          <SkeletonItem />
          <SkeletonItem />
        </LoadingRegion>
      ) : sessions.status === "error" ? (
        <InlineError message={sessions.error.message} onRetry={sessions.reload} />
      ) : list.length === 0 ? (
        <EmptyState icon={Monitor} title="No active sessions" headingLevel={4}>
          {person.status === "deactivated" ? `${first} was signed out everywhere when the account was deactivated.` : `${first} is not signed in on any device.`}
        </EmptyState>
      ) : (
        <>
          <SessionList sessions={list} onRevoke={(s) => void revoke(s)} busyId={busyId} />
          {!isSelf ? (
            <Button variant="secondary" icon={LogOut} onClick={() => setConfirmOpen(true)} className="mt-2 w-full sm:hidden">
              Sign out everywhere
            </Button>
          ) : null}
          {isSelf ? <ViewAllFoot href={routes.settings("sessions")}>Manage your sessions</ViewAllFoot> : null}
        </>
      )}
      <ConfirmModal
        open={confirmOpen}
        onClose={() => {
          setConfirmOpen(false);
          revokeAllState.reset();
        }}
        icon={LogOut}
        title={`Sign ${first} out everywhere?`}
        confirmLabel="Sign out everywhere"
        busy={revokeAllState.busy}
        busyLabel="Signing out..."
        error={revokeAllState.error?.message}
        onConfirm={async () => {
          const ended = await revokeAll();
          if (ended === undefined) return;
          setConfirmOpen(false);
          toast({ title: `${first} was signed out of ${ended} ${ended === 1 ? "session" : "sessions"}` });
          onChanged();
        }}
      >
        {first} is signed out on {list.length} {list.length === 1 ? "device" : "devices"} and must sign in again. Nothing else changes.
      </ConfirmModal>
    </Panel>
  );
}

function InlineError({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 py-2">
      <span role="alert" className="type-ui text-danger">
        {message}
      </span>
      <Button size="sm" variant="secondary" icon={RotateCcw} onClick={onRetry}>
        Retry
      </Button>
    </div>
  );
}

type Pending = "password" | "twofa" | null;

function ActionsPanel({ person, isSelf, onChanged, onAudited }: { person: PersonAccount; isSelf: boolean; onChanged: (p: PersonAccount) => void; onAudited: () => void }) {
  const { toast } = useToast();
  const first = shortName(person.name);
  const [pending, setPending] = useState<Pending>(null);
  const [resetPassword, passwordState] = useAction(() => api.people.resetPassword(person.id));
  const [resetTwoFactor, twoFactorState] = useAction(() => api.people.resetTwoFactor(person.id));
  const [deactivate, deactivateState] = useAction(() => api.people.deactivate(person.id));

  if (isSelf) {
    return (
      <Panel title="Account actions" icon={KeyRound}>
        <div className="flex flex-col gap-2">
          <p className="bb-muted m-0 type-meta">These are for other people&apos;s accounts.</p>
          <ViewAllFoot href={routes.settings("security")}>Change your password and 2FA</ViewAllFoot>
        </div>
      </Panel>
    );
  }

  const close = () => {
    setPending(null);
    passwordState.reset();
    twoFactorState.reset();
  };

  const runDeactivate = async () => {
    const next = await deactivate();
    if (!next) return;
    onChanged(next);
    toast({
      title: `${person.name} deactivated`,
      description: "Signed out everywhere. Their work stays.",
      onUndo: async () => {
        try {
          onChanged(await api.people.reactivate(person.id));
          toast({ title: `${first} can sign in again` });
        } catch (error) {
          toast({ tone: "danger", title: "Could not reactivate", description: errorMessage(error) });
        }
      },
    });
  };

  const rows: Array<{ key: string; title: string; text: string; icon: typeof KeyRound; tone?: string; action: ReactNode }> = [];
  if (person.status === "active") {
    rows.push({
      key: "password",
      title: "Reset password",
      text: "Emails a one-time password",
      icon: KeyRound,
      action: (
        <Button size="sm" icon={KeyRound} onClick={() => setPending("password")}>
          Reset password
        </Button>
      ),
    });
  }
  if (person.twoFactorEnabled) {
    rows.push({
      key: "twofa",
      title: "Reset 2FA",
      text: "Lost phone or recovery codes",
      icon: Shield,
      tone: "is-due-soon",
      action: (
        <Button size="sm" icon={Shield} onClick={() => setPending("twofa")}>
          Reset 2FA
        </Button>
      ),
    });
  }
  if (person.status !== "deactivated") {
    rows.push({
      key: "deactivate",
      title: "Deactivate",
      text: "Blocks sign-in. Reversible",
      icon: UserX,
      tone: "is-overdue",
      action: (
        <Button size="sm" variant="danger" icon={UserX} busy={deactivateState.busy} busyLabel="Deactivating..." onClick={() => void runDeactivate()}>
          Deactivate
        </Button>
      ),
    });
  }

  return (
    <Panel title="Account actions" icon={KeyRound}>
      {rows.length === 0 ? (
        <EmptyState icon={UserX} title="Account is deactivated" headingLevel={4}>
          Reactivate it to reset the password or 2FA.
        </EmptyState>
      ) : (
        <ul className="m-0 flex list-none flex-col p-0" aria-label="Account actions">
          {rows.map((row) => {
            const Icon = row.icon;
            return (
              <li key={row.key} className={cx(ROW_LINK, "bb-actionrow", row.tone)}>
                <span className="bb-sessionrow__device" aria-hidden>
                  <Icon className="bb-ico" aria-hidden />
                </span>
                <span className="flex min-w-0 flex-1 basis-32 flex-col gap-0.5">
                  <span className="bb-row__title type-ui">
                    <span className="font-semibold">{row.title}</span>
                  </span>
                  <span className="bb-row__meta bb-muted type-meta">{row.text}</span>
                </span>
                {row.action}
              </li>
            );
          })}
        </ul>
      )}
      {deactivateState.error ? (
        <Alert tone="danger" title="Could not deactivate" className="mt-3" urgent>
          {deactivateState.error.message}
        </Alert>
      ) : null}

      <ConfirmModal
        open={pending === "password"}
        onClose={close}
        icon={KeyRound}
        title={`Reset ${first}'s password?`}
        confirmLabel="Reset password"
        busy={passwordState.busy}
        busyLabel="Sending..."
        error={passwordState.error?.message}
        onConfirm={async () => {
          const result = await resetPassword();
          if (!result) return;
          close();
          onAudited();
          toast({ title: `Temporary password emailed to ${result.emailedTo}`, description: "It works once and expires in 24 hours." });
        }}
      >
        We email {first} a temporary password that works once and expires in 24 hours. You will not see it. {first} must choose a new password after signing in.
      </ConfirmModal>
      <ConfirmModal
        open={pending === "twofa"}
        onClose={close}
        icon={Shield}
        title={`Reset ${first}'s 2FA?`}
        confirmLabel="Reset 2FA"
        busy={twoFactorState.busy}
        busyLabel="Resetting..."
        error={twoFactorState.error?.message}
        onConfirm={async () => {
          const next = await resetTwoFactor();
          if (!next) return;
          close();
          onChanged(next);
          toast({ title: `${first}'s 2FA was reset`, description: needsTwoFactor(next.level) ? `${first} must set it up again at next sign-in.` : undefined });
        }}
      >
        {first}&apos;s authenticator app, email codes and recovery codes stop working.{" "}
        {needsTwoFactor(person.level) ? `As ${LEVEL_LABEL[person.level] === "Admin" ? "an Admin" : "a Superadmin"}, ${first} must set up 2FA again before using Big-Matrix Ops.` : `${first} can set it up again any time.`}
      </ConfirmModal>
    </Panel>
  );
}

function ActivityPanel({ activity }: { activity: ResourceResult<Page<AuditEntry>> }) {
  return (
    <Panel
      title="Recent activity"
      icon={History}
      actions={<ViewAllLink href={routes.audit} label="View all of the audit log" />}
      bodyClassName="standard:px-1.5 standard:py-1.5"
    >
      {activity.status === "loading" ? (
        <LoadingRegion label="Loading recent activity" className="flex flex-col gap-3 py-2">
          <SkeletonText lines={["70%", "50%"]} />
          <SkeletonText lines={["60%", "40%"]} />
        </LoadingRegion>
      ) : activity.status === "error" ? (
        <InlineError message={activity.error.message} onRetry={activity.reload} />
      ) : activity.data.items.length === 0 ? (
        <EmptyState icon={History} title="No audited activity" headingLevel={4}>
          Role changes, resets and sign-outs for this person show here.
        </EmptyState>
      ) : (
        <ul className="m-0 flex list-none flex-col p-0" aria-label="Recent activity">
          {activity.data.items.map((entry) => (
            <li key={entry.id} className={cx(ROW_LINK, "items-start")}>
              <span className="flex min-w-0 flex-1 flex-col gap-1.5">
                <AuditActionLabel entry={entry} className="bb-row__title type-ui font-semibold" />
                <span className="bb-row__meta bb-muted type-meta">{entry.details}</span>
                <span className="flex flex-wrap gap-1">
                  <MetaChip icon={Clock}>
                    <time dateTime={entry.at} title={formatDateTime(entry.at)}>
                      {formatRelative(entry.at)}
                    </time>
                  </MetaChip>
                  <MetaChip icon={User}>{entry.actor.name}</MetaChip>
                </span>
              </span>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}