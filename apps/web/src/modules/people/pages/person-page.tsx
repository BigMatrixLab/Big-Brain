"use client";

import { useState, type ReactNode } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Building2, FlaskConical, History, KeyRound, LogOut, Mail, Monitor, RotateCcw, Shield, ShieldCheck, User, UserX } from "lucide-react";
import { ApiError } from "@big-brain/api-client";
import type { AccountSession, AuditEntry, EntityId, Level, Page, PersonAccount, RoleSummary } from "@big-brain/types";
import { formatDate, formatDateTime, formatRelative } from "@big-brain/shared";
import {
  Alert,
  Avatar,
  Button,
  Checkbox,
  EmptyState,
  LoadingRegion,
  Panel,
  RoleBadge,
  RoleName,
  Select,
  Skeleton,
  SkeletonItem,
  SkeletonText,
  Tabs,
  useToast,
} from "@big-brain/ui";
import { api } from "@/shared/api/client";
import { useAction, useResource, type ResourceResult } from "@/shared/data/use-resource";
import { routes } from "@/shared/nav/routes";
import { useViewer } from "@/shared/session/viewer";
import { PageHeader, usePageTitle } from "@/shell/page-header";
import { PageError, RequireLevel } from "@/shell/states";
import { AuditMiniList } from "@/modules/audit/components/audit-parts";
import { PersonDocuments } from "@/modules/documents/components/person-documents";
import { ConfirmModal } from "../components/confirm-modal";
import { AccountStatusTag, EntityList, LevelLabel, TwoFactorTag } from "../components/person-badges";
import { SalaryPanel } from "../components/salary-panel";
import { SessionList, sessionName } from "../components/session-list";
import { LEVEL_LABEL, LEVELS, entityWords, needsTwoFactor, shortName } from "../lib/labels";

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
  const params = useSearchParams();
  const router = useRouter();
  const id = params.get("id") ?? "";
  const tab = params.get("tab") === "documents" ? "documents" : "overview";
  const { can, viewer, reload: reloadViewer } = useViewer();
  const isSuperadmin = can("superadmin");
  const account = useResource(
    () => (id ? api.people.account(id) : Promise.reject(new ApiError("not_found", "No person was chosen. Open someone from the People list.", 404))),
    [id],
  );
  const roles = useResource(() => (isSuperadmin ? api.people.roles() : Promise.resolve<RoleSummary[]>([])), [isSuperadmin]);
  const sessions = useResource(() => (isSuperadmin && id ? api.people.sessions(id) : Promise.resolve<AccountSession[]>([])), [id, isSuperadmin]);
  const activity = useResource(() => (isSuperadmin && id ? api.audit.list({ personId: id, limit: 8 }) : Promise.resolve(EMPTY_PAGE)), [id, isSuperadmin]);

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
      <Tabs
        label="Person sections"
        value={tab}
        onValueChange={(next) => router.replace(next === "documents" ? routes.personDocuments(person.id) : routes.person(person.id), { scroll: false })}
        items={[
          { id: "overview", label: "Overview" },
          { id: "documents", label: "Documents" },
        ]}
        className="mb-4"
      >
        {tab === "documents" ? (
          <PersonDocuments person={person} openId={params.get("doc")} />
        ) : (
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,360px)]">
            <div className="flex min-w-0 flex-col gap-5">
              <ProfilePanel person={person} />
              <AccessPanel person={person} roles={roles.status === "ready" ? roles.data : []} canEdit={isSuperadmin} onChanged={changed} />
              {isSuperadmin ? <SessionsPanel person={person} isSelf={isSelf} sessions={sessions} onChanged={() => { sessions.reload(); activity.reload(); }} /> : null}
            </div>
            <div className="flex min-w-0 flex-col gap-5">
              {isSuperadmin ? <ActionsPanel person={person} isSelf={isSelf} onChanged={changed} onAudited={activity.reload} /> : null}
              {isSuperadmin ? <SalaryPanel personId={person.id} personName={person.name} /> : null}
              {isSuperadmin ? <ActivityPanel activity={activity} /> : null}
              {!isSuperadmin ? (
                <Alert tone="info" title="View only">
                  Only Superadmins can change roles, levels or accounts.
                </Alert>
              ) : null}
            </div>
          </div>
        )}
      </Tabs>
    </>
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

function KeyValue({ items }: { items: Array<[label: string, value: ReactNode]> }) {
  return (
    <dl className="bb-kv m-0 max-sm:grid-cols-1 max-sm:gap-y-1">
      {items.map(([label, value]) => (
        <div key={label} className="contents">
          <dt className="max-sm:mt-2">{label}</dt>
          <dd>{value}</dd>
        </div>
      ))}
    </dl>
  );
}

function ProfilePanel({ person }: { person: PersonAccount }) {
  return (
    <Panel title="Profile" icon={User}>
      <div className="flex flex-col gap-5">
        <div className="flex items-center gap-4">
          <Avatar name={person.name} color={person.role.color} src={person.avatarUrl} size="lg" />
          <div className="flex min-w-0 flex-col gap-1">
            <RoleName name={person.name} color={person.role.color} className="type-section" />
            <span className="flex flex-wrap items-center gap-2">
              <RoleBadge role={person.role} level={person.level} />
              {person.title ? <span className="bb-muted type-meta">{person.title}</span> : null}
            </span>
          </div>
        </div>
        <KeyValue
          items={[
            ["Email", <a key="e" className="bb-link break-all" href={`mailto:${person.email}`}>{person.email}</a>],
            ["Phone", person.phone ?? <span className="text-text-muted">Not added</span>],
            ["Status", <AccountStatusTag key="s" status={person.status} />],
            ["2FA", <TwoFactorTag key="t" enabled={person.twoFactorEnabled} level={person.level} />],
            ["Joined", person.status === "invited" ? <span className="text-text-muted">Invited {formatDate(person.invitedAt ?? person.joinedAt)}</span> : formatDate(person.joinedAt)],
            [
              "Last active",
              person.lastActiveAt ? <time dateTime={person.lastActiveAt} title={formatDateTime(person.lastActiveAt)}>{formatRelative(person.lastActiveAt)}</time> : <span className="text-text-muted">Never signed in</span>,
            ],
          ]}
        />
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
        <KeyValue
          items={[
            ["Role", <RoleBadge key="r" role={person.role} level={person.level} />],
            ["Level", <LevelLabel key="l" level={person.level} />],
            ["Entities", <EntityList key="n" ids={person.entityIds} />],
          ]}
        />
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
    <Panel title="Role and access" icon={ShieldCheck} meta={<span className="max-sm:hidden">Changes apply at once</span>}>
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
          <div className="flex flex-wrap gap-x-6 gap-y-2">
            {(
              [
                ["solutions", "Solutions", Building2],
                ["lab", "Lab", FlaskConical],
              ] as const
            ).map(([entity, word, Icon]) => (
              <Checkbox
                key={entity}
                label={
                  <span className="inline-flex items-center gap-1.5">
                    <Icon className="bb-ico text-text-muted" aria-hidden />
                    {word}
                  </span>
                }
                checked={person.entityIds.includes(entity)}
                disabled={entityState.busy || onlyEntity === entity}
                onCheckedChange={(on) => void toggleEntity(entity, on)}
              />
            ))}
          </div>
          <p className="bb-muted type-meta m-0">
            {entityState.error ? entityState.error.message : "Everyone belongs to at least one entity. Entities decide which projects, finance and documents they see."}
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
          {isSelf ? (
            <p className="bb-muted type-meta m-0 pt-2">
              To end your own sessions, use <Link href={routes.settings("sessions")} className="bb-link">Settings, Sessions</Link>.
            </p>
          ) : null}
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
        <p className="bb-muted m-0">
          These are for other people&apos;s accounts. Change your own password and 2FA in{" "}
          <Link href={routes.settings("security")} className="bb-link">
            Settings, Security
          </Link>
          .
        </p>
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

  const rows: Array<{ key: string; title: string; text: string; action: ReactNode }> = [];
  if (person.status === "active") {
    rows.push({
      key: "password",
      title: "Reset password",
      text: `Emails ${first} a temporary password. You never see it.`,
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
      text: "For a lost phone and lost recovery codes.",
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
      text: "Ends every session and blocks sign-in. Nothing is deleted; you can reactivate.",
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
        <p className="bb-muted m-0">Reactivate the account to reset its password or 2FA.</p>
      ) : (
        <ul className="m-0 flex list-none flex-col p-0">
          {rows.map((row) => (
            <li key={row.key} className="flex flex-wrap items-center gap-3 border-separator py-3 not-first:border-t first:pt-0">
              <span className="flex min-w-0 flex-1 basis-48 flex-col gap-0.5">
                <span className="type-ui font-semibold text-text">{row.title}</span>
                <span className="type-meta text-text-muted">{row.text}</span>
              </span>
              {row.action}
            </li>
          ))}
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
        {needsTwoFactor(person.level) ? `As ${LEVEL_LABEL[person.level] === "Admin" ? "an Admin" : "a Superadmin"}, ${first} must set up 2FA again before using Big Brain.` : `${first} can set it up again any time.`}
      </ConfirmModal>
    </Panel>
  );
}

function ActivityPanel({ activity }: { activity: ResourceResult<Page<AuditEntry>> }) {
  return (
    <Panel
      title="Recent activity"
      icon={History}
      actions={
        <Link href={routes.audit} className="bb-link type-meta">
          Open audit log
        </Link>
      }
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
        <AuditMiniList entries={activity.data.items} />
      )}
    </Panel>
  );
}
