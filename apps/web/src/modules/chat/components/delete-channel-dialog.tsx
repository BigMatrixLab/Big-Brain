"use client";

import { useState } from "react";
import { Trash2 } from "lucide-react";
import { Alert, Button, Modal, TextField } from "@big-brain/ui";
import { useAction } from "@/shared/data/use-resource";

interface DeleteChannelDialogProps {
  /** "#general", or a voice channel's name. */
  title: string;
  /** What to type to confirm: the channel's name without "#". */
  confirmName: string;
  voice?: boolean;
  onClose: () => void;
  onDelete: () => Promise<unknown>;
}

/** Superadmins (text channels) and Admins (voice channels): confirm deleting a channel for everyone. */
export function DeleteChannelDialog({ title, confirmName, voice = false, onClose, onDelete }: DeleteChannelDialogProps) {
  const [typed, setTyped] = useState("");
  const [run, { busy, error }] = useAction(async () => {
    await onDelete();
    return true as const;
  });
  const matches = typed.trim().toLowerCase() === confirmName.trim().toLowerCase();
  return (
    <Modal
      open
      onClose={busy ? () => undefined : onClose}
      role="alertdialog"
      icon={Trash2}
      title={`Delete ${title}?`}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={busy}>
            {voice ? "Keep room" : "Keep channel"}
          </Button>
          <Button variant="danger" icon={Trash2} disabled={!matches} busy={busy} busyLabel="Deleting..." onClick={() => void run().then((ok) => ok && onClose())}>
            {voice ? "Delete room" : "Delete channel"}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        <p className="m-0">
          {voice
            ? `${title} disappears for everyone and anyone in the meeting is disconnected. Meetings booked in it keep their time but lose the room.`
            : `${title} disappears for everyone: its messages, files and pins can no longer be opened, and its name is free for a new channel. To keep it readable instead, archive it.`}{" "}
          This is saved to the audit log.
        </p>
        <TextField label={`Type ${confirmName} to confirm`} value={typed} onValueChange={setTyped} autoComplete="off" data-autofocus />
        {error ? (
          <Alert tone="danger" title="Could not delete the channel">
            {error.message}
          </Alert>
        ) : null}
      </div>
    </Modal>
  );
}
