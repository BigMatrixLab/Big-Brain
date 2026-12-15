"use client";

import { useEffect, useState } from "react";
import { KeyRound, Mail, RefreshCw } from "lucide-react";
import type { GuestMeeting } from "@big-brain/types";
import { Button, Modal, Note, Switch, TextField, useToast } from "@big-brain/ui";
import { api } from "@/shared/api/client";
import { generatePassword, parseEmails, passwordError } from "../lib/guest-meeting-form";

interface DialogProps {
  meeting: GuestMeeting;
  open: boolean;
  onClose: () => void;
  onChanged: () => void;
}

/** Sets a new password, or turns it off. Guests already in the room stay; new joins need the new one. */
export function ChangePasswordDialog({ meeting, open, onClose, onChanged }: DialogProps) {
  const { toast } = useToast();
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | undefined>();
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    setPassword(generatePassword());
    setError(undefined);
  }, [open]);

  const save = async (next: string | null) => {
    if (next !== null) {
      const found = passwordError(next);
      setError(found);
      if (found) return;
    }
    setBusy(true);
    try {
      await api.guestMeetings.update(meeting.id, { password: next });
      toast({ title: next === null ? "Password removed" : "Password changed", tone: "success" });
      onChanged();
      onClose();
    } catch (e) {
      toast({ title: e instanceof Error ? e.message : "Could not change the password.", tone: "danger" });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      icon={KeyRound}
      title="Change password"
      className="w-[480px]!"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          {meeting.password ? (
            <Button disabled={busy} onClick={() => void save(null)}>
              Remove password
            </Button>
          ) : null}
          <Button variant="solid" icon={KeyRound} busy={busy} busyLabel="Saving..." onClick={() => void save(password)}>
            Save password
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <div className="flex items-end gap-2">
          <TextField
            className="flex-1"
            label="New password"
            value={password}
            onValueChange={(v) => {
              setPassword(v);
              if (error) setError(passwordError(v));
            }}
            error={error}
            inputClassName="bb-mono"
            autoComplete="off"
            spellCheck={false}
          />
          <Button icon={RefreshCw} aria-label="Make a new password" title="Make a new password" onClick={() => setPassword(generatePassword())}>
            New
          </Button>
        </div>
        <Note size="small">People already in the room stay. Anyone joining after this needs the new password.</Note>
      </div>
    </Modal>
  );
}

/** Makes a new link. The old one stops working, so it is confirmed first. */
export function NewLinkDialog({ meeting, open, onClose, onChanged }: DialogProps) {
  const { toast } = useToast();
  const [busy, setBusy] = useState(false);
  const renew = async () => {
    setBusy(true);
    try {
      await api.guestMeetings.update(meeting.id, { regenerateLink: true });
      toast({ title: "New link made. Copy it and share it again.", tone: "success" });
      onChanged();
      onClose();
    } catch (e) {
      toast({ title: e instanceof Error ? e.message : "Could not make a new link.", tone: "danger" });
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal
      open={open}
      onClose={onClose}
      icon={RefreshCw}
      title="Make a new link"
      className="w-[480px]!"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Keep the current link
          </Button>
          <Button variant="solid" icon={RefreshCw} busy={busy} busyLabel="Making..." onClick={() => void renew()}>
            Make a new link
          </Button>
        </>
      }
    >
      <Note size="small">The current link stops working at once. People already in the room stay, but anyone else needs the new link.</Note>
    </Modal>
  );
}

/** Emails the link (and, if chosen, the password) with an add-to-calendar link when the meeting has a start time. */
export function InviteDialog({ meeting, open, onClose }: Omit<DialogProps, "onChanged">) {
  const { toast } = useToast();
  const [text, setText] = useState("");
  const [includePassword, setIncludePassword] = useState(true);
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | undefined>();
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    setText("");
    setNote("");
    setError(undefined);
    setIncludePassword(true);
  }, [open]);

  const send = async () => {
    const { valid, invalid } = parseEmails(text);
    if (valid.length === 0) return setError("Enter at least one email address.");
    if (invalid.length > 0) return setError(`This does not look like an email: ${invalid[0]}. Fix it or remove it.`);
    if (valid.length > 20) return setError("Invite up to 20 people at a time.");
    setError(undefined);
    setBusy(true);
    try {
      const sent = await api.guestMeetings.invite(meeting.id, { emails: valid, includePassword: meeting.password ? includePassword : false, note: note.trim() || undefined });
      toast({ title: sent === 1 ? "Invite is on its way" : `${sent} invites are on their way`, tone: "success" });
      onClose();
    } catch (e) {
      toast({ title: e instanceof Error ? e.message : "Could not send the invites.", tone: "danger" });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      icon={Mail}
      title="Invite by email"
      className="w-[520px]!"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="solid" icon={Mail} busy={busy} busyLabel="Sending..." onClick={() => void send()}>
            Send invites
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <TextField label="Email addresses" hint="Separate several with commas or spaces." value={text} onValueChange={(v) => { setText(v); if (error) setError(undefined); }} error={error} autoComplete="off" spellCheck={false} />
        <TextField label="Message (optional)" value={note} onValueChange={setNote} maxLength={500} />
        {meeting.password ? <Switch label="Include the password in the email" checked={includePassword} onCheckedChange={setIncludePassword} /> : null}
        {meeting.startsAt ? <Note size="small">The email includes an Add to Google Calendar link.</Note> : null}
      </div>
    </Modal>
  );
}
