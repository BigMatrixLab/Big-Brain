"use client";

import { useState } from "react";
import { LogOut, Monitor } from "lucide-react";
import type { AccountSession, PersonAccount } from "@big-brain/types";
import { Button, EmptyState, LoadingRegion, Panel, SkeletonItem, useToast } from "@big-brain/ui";
import { api } from "@/shared/api/client";
import { useAction, type ResourceResult } from "@/shared/data/use-resource";
import { routes } from "@/shared/nav/routes";
import { ViewAllFoot } from "@/modules/dashboards/components/pieces";
import { ConfirmModal } from "../confirm-modal";
import { SessionList, sessionName } from "../session-list";
import { shortName } from "../../lib/labels";
import { errorMessage, InlineError } from "./profile-parts";

export function SessionsPanel({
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
