"use client";

import { useState } from "react";
import { CircleX } from "lucide-react";
import type { Meeting } from "@big-brain/types";
import { Alert, Button, Modal, TextArea } from "@big-brain/ui";
import { api } from "@/shared/api/client";
import { useAction } from "@/shared/data/use-resource";

export interface CancelDialogProps {
  open: boolean;
  meeting: Pick<Meeting, "id" | "title" | "invitees">;
  onClose: () => void;
  onCancelled: (meeting: Meeting) => void;
}

/**
 * Confirms cancelling: it notifies every invitee, so it cannot be undone.
 * "Keep meeting" is focused first; Return does not trigger "Cancel meeting".
 */
export function CancelDialog({ open, meeting, onClose, onCancelled }: CancelDialogProps) {
  const [reason, setReason] = useState("");
  const [cancel, state] = useAction((why: string) => api.meetings.cancel(meeting.id, why));
  const count = meeting.invitees.length;

  const close = () => {
    state.reset();
    onClose();
  };

  return (
    <Modal
      open={open}
      onClose={close}
      role="alertdialog"
      icon={CircleX}
      title={`Cancel ${meeting.title}?`}
      footer={
        <>
          <Button variant="secondary" onClick={close} data-autofocus>
            Keep meeting
          </Button>
          <Button
            variant="danger"
            busy={state.busy}
            busyLabel="Cancelling..."
            onClick={async () => {
              const result = await cancel(reason);
              if (result) {
                setReason("");
                onCancelled(result);
              }
            }}
          >
            Cancel meeting
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <p className="m-0">
          {count === 1 ? "The invitee gets" : `All ${count} invitees get`} an email and a message from you saying it is cancelled. The meeting stays on
          record with its notes and action items.
        </p>
        <TextArea label="Reason" optional hint="Shown to invitees." rows={2} maxRows={5} limit={500} value={reason} onValueChange={setReason} />
        {state.error && (
          <Alert tone="danger" title="Could not cancel the meeting" urgent>
            {state.error.message}
          </Alert>
        )}
      </div>
    </Modal>
  );
}
