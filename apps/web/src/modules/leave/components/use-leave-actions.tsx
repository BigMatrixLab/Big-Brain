"use client";

import { useState, type ReactNode } from "react";
import { CircleCheck, CircleX, Undo2 } from "lucide-react";
import type { LeaveRequest } from "@big-brain/types";
import { useToast } from "@big-brain/ui";
import { api } from "@/shared/api/client";
import { rangeLabel, requestSummary } from "../lib/leave-view";
import { errorText } from "./leave-parts";
import { NoteModal } from "./note-modal";

export interface LeaveActions {
  withdraw: (r: LeaveRequest) => Promise<void>;
  approve: (r: LeaveRequest) => Promise<void>;
  askDecline: (r: LeaveRequest) => void;
  askCancel: (r: LeaveRequest) => void;
  /** Id of the request being changed, to disable its buttons. */
  busyId: string | null;
  /** The decline and cancel modals. Render once. */
  modals: ReactNode;
}

/**
 * Every change to a leave request (withdraw with Undo, approve, decline, cancel), shared by the lists and the side sheet.
 * `onChanged` gets the updated request so the caller can refresh what it shows.
 */
export function useLeaveActions(onChanged: (updated: LeaveRequest) => void): LeaveActions {
  const { toast } = useToast();
  const [busyId, setBusyId] = useState<string | null>(null);
  const [asking, setAsking] = useState<{ kind: "decline" | "cancel"; request: LeaveRequest } | null>(null);

  const fail = (title: string, error: unknown) => toast({ tone: "danger", title, description: errorText(error) });

  const run = async (r: LeaveRequest, change: () => Promise<LeaveRequest>, title: string): Promise<void> => {
    setBusyId(r.id);
    try {
      const updated = await change();
      onChanged(updated);
      toast({ tone: "success", icon: CircleCheck, title, description: `${r.person.name}, ${requestSummary(r)}, ${rangeLabel(r.startOn, r.endOn, r.part)}` });
    } catch (error) {
      fail("That did not work", error);
    } finally {
      setBusyId(null);
    }
  };

  const withdraw = async (r: LeaveRequest) => {
    setBusyId(r.id);
    try {
      const updated = await api.leave.withdraw(r.id);
      onChanged(updated);
      toast({
        tone: "info",
        icon: Undo2,
        title: "Leave request withdrawn",
        description: `${requestSummary(r)}, ${rangeLabel(r.startOn, r.endOn, r.part)}`,
        // A withdrawn request cannot be reopened, so Undo asks again with the same details.
        onUndo: () => {
          void api.leave
            .createRequest({
              typeId: r.type.id,
              start: r.startOn,
              end: r.endOn,
              part: r.part,
              reason: r.reason,
              attachmentFileId: r.attachment?.fileId ?? null,
              coverUserId: r.cover?.id ?? null,
            })
            .then(onChanged, (error: unknown) => fail("Could not ask again", error));
        },
      });
    } catch (error) {
      fail("Not withdrawn", error);
    } finally {
      setBusyId(null);
    }
  };

  const modals = (
    <>
      <NoteModal
        open={asking?.kind === "decline"}
        onClose={() => setAsking(null)}
        icon={CircleX}
        title={asking ? `Decline ${asking.request.person.name}'s request?` : "Decline request?"}
        noteLabel="Reason"
        noteHint="They see this note with the decision."
        required
        confirmLabel="Decline request"
        busyLabel="Declining..."
        confirmIcon={CircleX}
        onConfirm={async (note) => {
          const request = asking?.request;
          if (!request) return;
          const updated = await api.leave.decline(request.id, { note });
          setAsking(null);
          onChanged(updated);
          toast({ tone: "attention", icon: CircleX, title: "Leave declined", description: `${request.person.name}, ${requestSummary(request)}` });
        }}
      >
        {asking ? `${requestSummary(asking.request)}, ${rangeLabel(asking.request.startOn, asking.request.endOn, asking.request.part)}. Nothing is deleted; the request stays in the list as declined.` : null}
      </NoteModal>
      <NoteModal
        open={asking?.kind === "cancel"}
        onClose={() => setAsking(null)}
        icon={CircleX}
        title="Cancel this leave?"
        noteLabel="Note"
        noteHint="Optional. Say why it is cancelled."
        confirmLabel="Cancel leave"
        busyLabel="Cancelling..."
        confirmIcon={CircleX}
        danger
        onConfirm={async (note) => {
          const request = asking?.request;
          if (!request) return;
          const updated = await api.leave.cancel(request.id, note ? { note } : {});
          setAsking(null);
          onChanged(updated);
          toast({ tone: "info", icon: CircleX, title: "Leave cancelled", description: "The days went back to the balance." });
        }}
      >
        {asking ? `${requestSummary(asking.request)}, ${rangeLabel(asking.request.startOn, asking.request.endOn, asking.request.part)}. The days return to the balance. To take this leave again, ask for it again.` : null}
      </NoteModal>
    </>
  );

  return {
    withdraw,
    approve: (r) => run(r, () => api.leave.approve(r.id), "Leave approved"),
    askDecline: (r) => setAsking({ kind: "decline", request: r }),
    askCancel: (r) => setAsking({ kind: "cancel", request: r }),
    busyId,
    modals,
  };
}
