"use client";

import { useState, type ReactNode } from "react";
import { KeyRound, Shield, UserX } from "lucide-react";
import type { PersonAccount } from "@big-brain/types";
import { Button, EmptyState, Panel, cx, useToast } from "@big-brain/ui";
import { api } from "@/shared/api/client";
import { useAction } from "@/shared/data/use-resource";
import { routes } from "@/shared/nav/routes";
import { ROW_LINK, ViewAllFoot } from "@/modules/dashboards/components/pieces";
import { ConfirmModal } from "../confirm-modal";
import { LEVEL_LABEL, needsTwoFactor, shortName } from "../../lib/labels";

type Pending = "password" | "twofa" | null;

export function ActionsPanel({ person, isSelf, onChanged, onAudited, onOffboard }: { person: PersonAccount; isSelf: boolean; onChanged: (p: PersonAccount) => void; onAudited: () => void; onOffboard: () => void }) {
  const { toast } = useToast();
  const first = shortName(person.name);
  const [pending, setPending] = useState<Pending>(null);
  const [resetPassword, passwordState] = useAction(() => api.people.resetPassword(person.id));
  const [resetTwoFactor, twoFactorState] = useAction(() => api.people.resetTwoFactor(person.id));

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
    </Panel>
  );
}
