"use client";

import { useState } from "react";
import { LogOut, Monitor } from "lucide-react";
import type { AccountSession } from "@big-brain/types";
import { Button, EmptyState, LoadingRegion, Panel, SkeletonItem, useToast } from "@big-brain/ui";
import { api } from "@/shared/api/client";
import { useAction, useResource } from "@/shared/data/use-resource";
import { PageError } from "@/shell/states";
import { ConfirmModal } from "@/modules/people/components/confirm-modal";
import { SessionList, sessionName } from "@/modules/people/components/session-list";

export function SessionsSection() {
  const sessions = useResource(() => api.people.sessions(), []);
  const { toast } = useToast();
  const [busyId, setBusyId] = useState<string | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [revokeOthers, revoking] = useAction(() => api.people.revokeOtherSessions());

  if (sessions.status === "loading") {
    return (
      <Panel title="Signed-in devices" icon={Monitor} headingLevel={3}>
        <LoadingRegion label="Loading your sessions" className="flex flex-col gap-5 py-2">
          <SkeletonItem />
          <SkeletonItem />
          <SkeletonItem />
        </LoadingRegion>
      </Panel>
    );
  }
  if (sessions.status === "error") return <PageError error={sessions.error} onRetry={sessions.reload} title="Could not load your sessions" />;

  const list = sessions.data;
  const others = list.filter((s) => !s.current);

  const revoke = async (session: AccountSession) => {
    setBusyId(session.id);
    try {
      await api.people.revokeSession(session.id);
      sessions.setData((rows) => rows.filter((s) => s.id !== session.id));
      toast({ title: `Signed out ${sessionName(session)}`, description: "That device must sign in again." });
    } catch (error) {
      toast({ tone: "danger", title: "Could not sign out that session", description: error instanceof Error ? error.message : undefined });
    } finally {
      setBusyId(null);
    }
  };

  return (
    <Panel
      title="Signed-in devices"
      icon={Monitor}
      headingLevel={3}
      meta={`${list.length} active`}
      actions={
        others.length > 0 ? (
          <Button size="sm" variant="secondary" icon={LogOut} onClick={() => setConfirmOpen(true)} className="max-sm:hidden">
            Sign out of all other sessions
          </Button>
        ) : undefined
      }
    >
      {list.length === 0 ? (
        <EmptyState icon={Monitor} title="No active sessions" headingLevel={4}>
          Each browser or phone you sign in on shows here, so you can sign it out.
        </EmptyState>
      ) : (
        <div className="flex flex-col gap-3">
          <SessionList sessions={list} onRevoke={(s) => void revoke(s)} busyId={busyId} />
          {others.length > 0 ? (
            <Button variant="secondary" icon={LogOut} onClick={() => setConfirmOpen(true)} className="sm:hidden">
              Sign out of all other sessions
            </Button>
          ) : (
            <p className="bb-muted type-meta m-0">You are only signed in here.</p>
          )}
        </div>
      )}
      <ConfirmModal
        open={confirmOpen}
        onClose={() => {
          setConfirmOpen(false);
          revoking.reset();
        }}
        icon={LogOut}
        title="Sign out of all other sessions?"
        confirmLabel="Sign out of other sessions"
        busy={revoking.busy}
        busyLabel="Signing out..."
        error={revoking.error?.message}
        onConfirm={async () => {
          const ended = await revokeOthers();
          if (ended === undefined) return;
          setConfirmOpen(false);
          sessions.setData((rows) => rows.filter((s) => s.current));
          toast({ title: `Signed out of ${ended} other ${ended === 1 ? "session" : "sessions"}` });
        }}
      >
        {others.length === 1 ? "1 other device" : `${others.length} other devices`} must sign in again. You stay signed in here.
      </ConfirmModal>
    </Panel>
  );
}
