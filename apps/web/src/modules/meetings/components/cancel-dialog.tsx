"use client";

import { useState } from "react";
import { CircleX } from "lucide-react";
import type { Meeting, MeetingScope } from "@big-brain/types";
import { formatShortDate } from "@big-brain/shared";
import { Alert, Button, Modal, Radio, RadioGroup, TextArea } from "@big-brain/ui";
import { api } from "@/shared/api/client";
import { useAction } from "@/shared/data/use-resource";

export interface CancelDialogProps {
  open: boolean;
  meeting: Pick<Meeting, "id" | "title" | "invitees" | "series" | "start">;
  onClose: () => void;
  onCancelled: (meeting: Meeting, scope: MeetingScope) => void;
}

/**
 * Confirms cancelling: it notifies every invitee, so it cannot be undone.
 * For a repeating meeting it asks "This meeting" or "This and following".
 * "Keep meeting" is focused first; Return does not trigger "Cancel meeting".
 */
export function CancelDialog({ open, meeting, onClose, onCancelled }: CancelDialogProps) {
  const [reason, setReason] = useState("");
  const [scope, setScope] = useState<MeetingScope>("this");
  const [cancel, state] = useAction((why: string, which: MeetingScope) => api.meetings.cancel(meeting.id, why, which));
  const count = meeting.invitees.length;
  const following = Boolean(meeting.series) && scope === "following";

  const close = () => {
    state.reset();
    setScope("this");
    onClose();
  };

  return (
    <Modal
      open={open}
      onClose={close}
      role="alertdialog"
      className="bb-cardsheet"
      icon={CircleX}
      title={following ? `Cancel ${meeting.title} from ${formatShortDate(meeting.start)} on?` : `Cancel ${meeting.title}?`}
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
              const result = await cancel(reason, meeting.series ? scope : "this");
              if (result) {
                setReason("");
                onCancelled(result, meeting.series ? scope : "this");
              }
            }}
          >
            {following ? "Cancel meetings" : "Cancel meeting"}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        {meeting.series && (
          <RadioGroup legend="Which meetings?" value={scope} onValueChange={(v) => setScope(v === "following" ? "following" : "this")}>
            <Radio value="this" label={`This meeting, ${formatShortDate(meeting.start)}`} />
            <Radio value="following" label="This and following meetings" />
          </RadioGroup>
        )}
        <p className="m-0">
          {count === 1 ? "The invitee gets" : `All ${count} invitees get`} an email and a message from you saying{" "}
          {following ? "they are" : "it is"} cancelled. {following ? "Earlier meetings and their notes stay as they are." : "The meeting stays on record with its notes and action items."}
        </p>
        <TextArea label="Reason" optional hint="Shown to invitees." rows={2} maxRows={5} limit={500} value={reason} onValueChange={setReason} />
        {state.error && (
          <Alert tone="danger" title="Could not cancel" urgent>
            {state.error.message}
          </Alert>
        )}
      </div>
    </Modal>
  );
}
