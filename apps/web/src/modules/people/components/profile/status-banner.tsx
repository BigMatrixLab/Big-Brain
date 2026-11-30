"use client";

import { Clock, Mail, RotateCcw, UserX, X } from "lucide-react";
import type { Person, ScheduledDeactivation } from "@big-brain/types";
import { formatDayKey } from "@big-brain/shared";
import { Alert, Button, useToast } from "@big-brain/ui";
import { api } from "@/shared/api/client";
import { useAction } from "@/shared/data/use-resource";
import { shortName } from "../../lib/labels";

export interface StatusBannerProps {
  person: Person;
  /** Set for Superadmins while an offboarding deactivation is scheduled. */
  scheduled: ScheduledDeactivation | null;
  /** A Superadmin looking at someone else. */
  canAct: boolean;
  /** Reload the profile after a change. */
  onChanged: () => void;
}

/** Deactivated, invited and "deactivates on" notices above the tabs. */
export function StatusBanner({ person, scheduled, canAct, onChanged }: StatusBannerProps) {
  const { toast } = useToast();
  const [reactivate, reactivating] = useAction(() => api.people.reactivate(person.id));
  const [resend, resending] = useAction(() => api.people.resendInvite(person.id));
  const [cancel, cancelling] = useAction(() => api.people.cancelScheduledDeactivation(person.id));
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
                  onChanged();
                  toast({ title: `${first} can sign in again`, description: "Reactivating does not undo anything that was handed over." });
                }
              }}
            >
              Reactivate
            </Button>
          ) : undefined
        }
      >
        {first} cannot sign in. Their cards, logs, messages and documents stay.
        {reactivating.error ? ` ${reactivating.error.message}` : ""}
      </Alert>
    );
  }

  if (scheduled && person.status === "active") {
    return (
      <Alert
        tone="attention"
        icon={Clock}
        title={`Deactivates on ${formatDayKey(scheduled.on)}`}
        className="mb-5"
        actions={
          canAct ? (
            <Button
              size="sm"
              variant="secondary"
              icon={X}
              busy={cancelling.busy}
              busyLabel="Cancelling..."
              onClick={async () => {
                const next = await cancel();
                if (next) {
                  onChanged();
                  toast({ title: `${first} stays active`, description: "The scheduled deactivation was cancelled. Handovers already made stay." });
                }
              }}
            >
              Cancel
            </Button>
          ) : undefined
        }
      >
        {first} is signed out at 18:00 Dhaka time that day. Everything handed over already stays handed over.
        {cancelling.error ? ` ${cancelling.error.message}` : ""}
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
                  onChanged();
                  toast({ title: `Invite sent again to ${person.email}` });
                }
              }}
            >
              Resend invite
            </Button>
          ) : undefined
        }
      >
        The setup link in the email works once.
        {resending.error ? ` ${resending.error.message}` : ""}
      </Alert>
    );
  }
  return null;
}
