"use client";

import { useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { KeyRound, Shield, Trash2, UserX } from "lucide-react";
import type { PersonAccount } from "@big-brain/types";
import { Button, cx, EmptyState, Note, Panel, useToast } from "@big-brain/ui";
import { api } from "@/shared/api/client";
import { useAction } from "@/shared/data/use-resource";
import { routes } from "@/shared/nav/routes";
import { ROW_LINK, ViewAllFoot } from "@/modules/dashboards/components/pieces";
import { ConfirmModal } from "../confirm-modal";
import { LEVEL_LABEL, needsTwoFactor, shortName } from "../../lib/labels";

type Pending = "password" | "passkeys" | "twofa" | "delete" | null;

export function ActionsPanel({ person, isSelf, onChanged, onAudited, onOffboard }: { person: PersonAccount; isSelf: boolean; onChanged: (p: PersonAccount) => void; onAudited: () => void; onOffboard: () => void }) {
  const { toast } = useToast();
  const router = useRouter();
  const first = shortName(person.name);
  const [pending, setPending] = useState<Pending>(null);
  const [resetPassword, passwordState] = useAction(() => api.people.resetPassword(person.id));
  const [resetTwoFactor, twoFactorState] = useAction(() => api.people.resetTwoFactor(person.id));
  const [removePasskeys, passkeysState] = useAction(() => api.people.removePasskeys(person.id));
  const [deletePerson, deleteState] = useAction(() => api.people.deletePerson(person.id).then(() => true as const));

  if (isSelf) {
    return (
      <Panel title="Account actions" icon={KeyRound}>
        <div className="flex flex-col gap-2">
          <Note>These are for other people&apos;s accounts.</Note>
          <ViewAllFoot href={routes.settings("security")}>Change your password, passkeys and 2FA</ViewAllFoot>
        </div>
      </Panel>
    );
  }

  const close = () => {
    setPending(null);
    passwordState.reset();
    twoFactorState.reset();
    passkeysState.reset();
    deleteState.reset();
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
  if (person.passkeyCount > 0) {
    rows.push({
      key: "passkeys",
      title: "Remove passkeys",
      text: `Lost or stolen device. ${person.passkeyCount} on the account`,
      icon: KeyRound,
      tone: "is-due-soon",
      action: (
        <Button size="sm" icon={KeyRound} onClick={() => setPending("passkeys")}>
          Remove passkeys
        </Button>
      ),
    });
  }
  if (person.status !== "deactivated") {
    rows.push({
      key: "offboard",
      title: "Offboard",
      text: "Hand over their work, then deactivate",
      icon: UserX,
      tone: "is-overdue",
      action: (
        <Button size="sm" variant="danger" icon={UserX} onClick={onOffboard}>
          Offboard
        </Button>
      ),
    });
  }

  // Any account can be deleted, active or not.
  rows.push({
    key: "delete",
    title: "Delete user",
    text: "Removes the account. Their work stays, as Deleted user",
    icon: Trash2,
    tone: "is-overdue",
    action: (
      <Button size="sm" variant="danger" icon={Trash2} onClick={() => setPending("delete")}>
        Delete user
      </Button>
    ),
  });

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
      <ConfirmModal
        open={pending === "passkeys"}
        onClose={close}
        icon={KeyRound}
        title={`Remove ${first}'s passkeys?`}
        confirmLabel="Remove passkeys"
        busy={passkeysState.busy}
        busyLabel="Removing..."
        error={passkeysState.error?.message}
        onConfirm={async () => {
          const next = await removePasskeys();
          if (!next) return;
          close();
          onChanged(next);
          toast({ title: `${first}'s passkeys were removed`, description: "If a device was lost, sign out their sessions too." });
        }}
      >
        None of them can sign in any more. {first} gets an email, signs in with their password, and can add new ones. Devices that are signed in stay signed in until you sign them out in Sessions.
      </ConfirmModal>
      <ConfirmModal
        open={pending === "delete"}
        onClose={close}
        icon={Trash2}
        title={`Delete ${person.name}?`}
        confirmLabel="Delete user"
        danger
        busy={deleteState.busy}
        busyLabel="Deleting..."
        error={deleteState.error?.message}
        onConfirm={async () => {
          if (!(await deletePerson())) return;
          close();
          toast({ title: `${person.name} was deleted`, description: "Everything they did stays, and now shows as Deleted user." });
          router.replace(routes.people);
        }}
      >
        {first} is signed out everywhere, leaves every channel, and their name, email, phone and photo are erased. Their cards, expenses, Log Book weeks, messages and history stay, and show as Deleted user. This cannot be undone.
      </ConfirmModal>
    </Panel>
  );
}
