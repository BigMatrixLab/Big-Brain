"use client";

import { useState } from "react";
import { Alert } from "@big-brain/ui";
import type { AccountSession, AuditEntry, Page, PersonAccount, RoleSummary } from "@big-brain/types";
import { api } from "@/shared/api/client";
import { useResource } from "@/shared/data/use-resource";
import { useViewer } from "@/shared/session/viewer";
import { AccessPanel } from "./access-panel";
import { AccountSummary } from "./account-summary";
import { ActionsPanel } from "./actions-panel";
import { ActivityPanel } from "./activity-panel";
import { OffboardSheet } from "./offboard-sheet";
import { TabData } from "./profile-parts";
import { SessionsPanel } from "./sessions-panel";

const EMPTY_PAGE: Page<AuditEntry> = { items: [], nextCursor: null, total: 0 };

/** Account tab (Admins read, Superadmins change): role and level, entities, sessions, resets, offboarding, activity. */
export function AccountTab({ personId, onProfileChanged }: { personId: string; onProfileChanged: () => void }) {
  const { can, viewer, reload: reloadViewer } = useViewer();
  const isSuperadmin = can("superadmin");
  const account = useResource(() => api.people.account(personId), [personId]);
  return (
    <TabData resource={account} label="the account">
      {(person) => (
        <AccountBody
          person={person}
          isSuperadmin={isSuperadmin}
          isSelf={person.id === viewer.id}
          setPerson={(next) => {
            account.setData(next);
            if (next.id === viewer.id) reloadViewer();
            onProfileChanged();
          }}
          onProfileChanged={onProfileChanged}
        />
      )}
    </TabData>
  );
}

function AccountBody({
  person,
  isSuperadmin,
  isSelf,
  setPerson,
  onProfileChanged,
}: {
  person: PersonAccount;
  isSuperadmin: boolean;
  isSelf: boolean;
  setPerson: (p: PersonAccount) => void;
  onProfileChanged: () => void;
}) {
  const id = person.id;
  const [offboarding, setOffboarding] = useState(false);
  const roles = useResource(() => (isSuperadmin ? api.people.roles() : Promise.resolve<RoleSummary[]>([])), [isSuperadmin]);
  const sessions = useResource(() => (isSuperadmin ? api.people.sessions(id) : Promise.resolve<AccountSession[]>([])), [id, isSuperadmin]);
  const activity = useResource(() => (isSuperadmin ? api.audit.list({ personId: id, limit: 8 }) : Promise.resolve(EMPTY_PAGE)), [id, isSuperadmin]);
  const weeks = useResource(() => api.logBook.weeks({ personId: id, count: 10 }), [id]);

  const changed = (next: PersonAccount) => {
    setPerson(next);
    activity.reload();
    sessions.reload();
  };

  return (
    <div className="flex flex-col gap-5">
      <AccountSummary person={person} sessions={isSuperadmin ? sessions : null} weeks={weeks} />
      {/* Same split as the Dashboard: the side column takes one third. Each card keeps its own height. */}
      <div className="bb-split grid grid-cols-1 items-start gap-5 lg:grid-cols-3">
        <div className="flex min-w-0 flex-col gap-5 lg:col-span-2">
          <AccessPanel person={person} roles={roles.status === "ready" ? roles.data : []} canEdit={isSuperadmin} onChanged={changed} />
          {isSuperadmin ? (
            <SessionsPanel
              person={person}
              isSelf={isSelf}
              sessions={sessions}
              onChanged={() => {
                sessions.reload();
                activity.reload();
              }}
            />
          ) : null}
        </div>
        <div className="flex min-w-0 flex-col gap-5">
          {isSuperadmin ? <ActionsPanel person={person} isSelf={isSelf} onChanged={changed} onAudited={activity.reload} onOffboard={() => setOffboarding(true)} /> : null}
          {isSuperadmin ? <ActivityPanel activity={activity} /> : null}
          {!isSuperadmin ? (
            <Alert tone="info" title="View only">
              Only Superadmins can change roles, levels or accounts.
            </Alert>
          ) : null}
        </div>
      </div>
      {isSuperadmin ? (
        <OffboardSheet
          open={offboarding}
          person={person}
          onClose={() => setOffboarding(false)}
          onDone={() => {
            activity.reload();
            sessions.reload();
            onProfileChanged();
          }}
        />
      ) : null}
    </div>
  );
}
