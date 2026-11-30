"use client";

import { CircleCheck, CircleX, Undo2 } from "lucide-react";
import type { LeaveRequest } from "@big-brain/types";
import { Button } from "@big-brain/ui";
import type { LeaveActions } from "./use-leave-actions";

/**
 * The buttons a viewer may use on one request. `decide` adds Approve and Decline for a Superadmin on a pending request.
 * Buttons name the person, so a list of them reads clearly to a screen reader. The API enforces every one of these.
 */
export function RequestActionButtons({ request: r, actions, decide, size = "sm" }: { request: LeaveRequest; actions: LeaveActions; decide?: boolean; size?: "sm" | "md" }) {
  const busy = actions.busyId === r.id;
  const buttons = [];
  if (decide && r.status === "pending") {
    buttons.push(
      <Button key="approve" size={size} icon={CircleCheck} disabled={busy} aria-label={`Approve ${r.person.name}'s request`} onClick={() => void actions.approve(r)}>
        Approve
      </Button>,
      <Button key="decline" size={size} variant="secondary" icon={CircleX} disabled={busy} aria-label={`Decline ${r.person.name}'s request`} onClick={() => actions.askDecline(r)}>
        Decline
      </Button>,
    );
  }
  if (r.canWithdraw) {
    buttons.push(
      <Button key="withdraw" size={size} variant="secondary" icon={Undo2} disabled={busy} aria-label={`Withdraw request for ${r.startOn}`} onClick={() => void actions.withdraw(r)}>
        Withdraw
      </Button>,
    );
  }
  if (r.canCancel) {
    buttons.push(
      <Button key="cancel" size={size} variant="secondary" icon={CircleX} disabled={busy} aria-label={`Cancel leave of ${r.person.name} from ${r.startOn}`} onClick={() => actions.askCancel(r)}>
        Cancel leave
      </Button>,
    );
  }
  return buttons.length > 0 ? <>{buttons}</> : null;
}
