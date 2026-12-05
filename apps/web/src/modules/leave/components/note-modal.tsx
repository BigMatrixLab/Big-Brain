"use client";

import { useEffect, useState, type ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import { Alert, Button, Modal, TextArea } from "@big-brain/ui";
import { useAction } from "@/shared/data/use-resource";

export interface NoteModalProps {
  open: boolean;
  onClose: () => void;
  title: string;
  icon: LucideIcon;
  /** A sentence on what happens and what is kept. */
  children?: ReactNode;
  noteLabel: string;
  noteHint?: string;
  /** A note is required (declining). Otherwise it is optional. */
  required?: boolean;
  confirmLabel: string;
  busyLabel: string;
  confirmIcon: LucideIcon;
  /** Danger look for what cannot be undone. */
  danger?: boolean;
  /** Runs the change. Throw (or reject) to show the message in the modal. */
  onConfirm: (note: string) => Promise<void>;
}

const MIN = 3;
const MAX = 300;

/** A small modal that asks for a note and confirms with the verb ("Decline request", "Cancel leave"). */
export function NoteModal({ open, onClose, title, icon, children, noteLabel, noteHint, required, confirmLabel, busyLabel, confirmIcon, danger, onConfirm }: NoteModalProps) {
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | undefined>();
  const [run, state] = useAction(onConfirm);

  useEffect(() => {
    if (!open) return;
    setNote("");
    setError(undefined);
    state.reset();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const check = (value: string): string | undefined => {
    const text = value.trim();
    if (required && text.length < MIN) return "Say why in a few words, at least 3 characters.";
    if (text.length > MAX) return `Shorten the note by ${text.length - MAX} characters.`;
    return undefined;
  };

  const submit = async () => {
    const problem = check(note);
    setError(problem);
    if (problem) return;
    await run(note.trim());
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      icon={icon}
      iconTone={danger ? "danger" : undefined}
      title={title}
      className="bb-cardsheet w-[480px]!"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Go back
          </Button>
          <Button variant={danger ? "danger" : "solid"} icon={confirmIcon} onClick={submit} busy={state.busy} busyLabel={busyLabel}>
            {confirmLabel}
          </Button>
        </>
      }
    >
      <form
        className="flex flex-col gap-4"
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          void submit();
        }}
      >
        {children ? <p className="bb-muted m-0">{children}</p> : null}
        <TextArea
          label={noteLabel}
          optional={!required}
          hint={noteHint}
          value={note}
          onValueChange={(value) => {
            setNote(value);
            if (error) setError(check(value));
          }}
          onBlur={() => setError(check(note))}
          error={error}
          limit={MAX}
          data-autofocus
        />
        {state.error ? (
          <Alert tone="danger" title="That did not work">
            {state.error.message}
          </Alert>
        ) : null}
      </form>
    </Modal>
  );
}
