"use client";

import { useEffect, useState } from "react";
import { Check, Copy, Link as LinkIcon, RefreshCw, Video } from "lucide-react";
import type { GuestMeeting } from "@big-brain/types";
import { Alert, Button, DateField, Modal, Note, Select, Switch, TextField, useToast } from "@big-brain/ui";
import { api } from "@/shared/api/client";
import { absoluteLink, draftErrors, draftToInput, emptyDraft, generatePassword, inviteText, GUEST_PEOPLE_OPTIONS, type GuestDraftErrors, type GuestMeetingDraft } from "../lib/guest-meeting-form";

export interface GuestMeetingDialogProps {
  open: boolean;
  onClose: () => void;
  /** Called after a meeting is made, so a list can reload. */
  onCreated?: (meeting: GuestMeeting) => void;
  /** "Open the room": the host joins from here. */
  onOpenRoom?: (meeting: GuestMeeting) => void;
}

/** Copies text and says so. A failed copy tells the person to select the text by hand. */
export function useCopy(): (text: string, what: string) => void {
  const { toast } = useToast();
  return (text, what) => {
    navigator.clipboard.writeText(text).then(
      () => toast({ title: `${what} copied`, tone: "success" }),
      () => toast({ title: `Could not copy the ${what.toLowerCase()}. Select it and copy by hand.`, tone: "danger" }),
    );
  };
}

/**
 * New guest meeting: a link for people outside Big Brain (decision 0021). The first step asks for the settings;
 * once made, the same dialog shows the link, the password and a ready-to-paste invite.
 */
export function GuestMeetingDialog({ open, onClose, onCreated, onOpenRoom }: GuestMeetingDialogProps) {
  const [draft, setDraft] = useState<GuestMeetingDraft>(() => emptyDraft());
  const [errors, setErrors] = useState<GuestDraftErrors>({});
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState<string | undefined>();
  const [made, setMade] = useState<GuestMeeting | null>(null);
  const copy = useCopy();

  useEffect(() => {
    if (!open) return;
    setDraft(emptyDraft());
    setErrors({});
    setFailed(undefined);
    setMade(null);
  }, [open]);

  const set = <K extends keyof GuestMeetingDraft>(key: K, value: GuestMeetingDraft[K]) => setDraft((d) => ({ ...d, [key]: value }));

  const create = async () => {
    const found = draftErrors(draft);
    setErrors(found);
    if (Object.keys(found).length > 0) return;
    setBusy(true);
    setFailed(undefined);
    try {
      const meeting = await api.guestMeetings.create(draftToInput(draft));
      setMade(meeting);
      onCreated?.(meeting);
    } catch (e) {
      setFailed(e instanceof Error && e.message ? e.message : "Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  };

  if (made) {
    const link = absoluteLink(made.joinUrl, window.location.origin);
    return (
      <Modal
        open={open}
        onClose={onClose}
        icon={Check}
        iconTone="success"
        title="Your guest meeting is ready"
        className="w-[520px]!"
        footer={
          <>
            <Button variant="ghost" onClick={onClose}>
              Done
            </Button>
            {onOpenRoom ? (
              <Button variant="solid" icon={Video} onClick={() => onOpenRoom(made)}>
                Open the room
              </Button>
            ) : null}
          </>
        }
      >
        <div className="flex flex-col gap-4">
          <div className="flex items-end gap-2">
            <TextField className="min-w-0 flex-1" label="Meeting link" value={link} readOnly icon={LinkIcon} onFocus={(e) => e.currentTarget.select()} />
            <Button icon={Copy} aria-label="Copy link" title="Copy link" onClick={() => copy(link, "Link")} />
          </div>
          {made.password ? (
            <div className="flex items-end gap-2">
              <TextField className="min-w-0 flex-1" label="Password" value={made.password} readOnly inputClassName="bb-mono" onFocus={(e) => e.currentTarget.select()} />
              <Button icon={Copy} aria-label="Copy password" title="Copy password" onClick={() => copy(made.password as string, "Password")} />
            </div>
          ) : null}
          <Button icon={Copy} onClick={() => copy(inviteText(made, link), "Invite")}>
            Copy invite
          </Button>
          <Note size="small">
            {made.accessMode === "approval" ? "Guests wait in a lobby until you let them in. " : "Anyone with the link can join. "}
            {made.endsAt ? "The link stops working when the end time passes. " : "The link stays open until you end the meeting. "}
            You can find this meeting again on the Meetings page.
          </Note>
        </div>
      </Modal>
    );
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      icon={LinkIcon}
      title="New guest meeting"
      className="w-[560px]!"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="solid" icon={LinkIcon} busy={busy} busyLabel="Creating..." onClick={() => void create()}>
            Create link
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <Note size="small">A link for people outside Big Brain. They join the meeting only; they never see anything else here.</Note>
        <TextField
          label="Title"
          value={draft.title}
          onValueChange={(v) => {
            set("title", v);
            if (errors.title) setErrors((e) => ({ ...e, title: draftErrors({ ...draft, title: v }).title }));
          }}
          error={errors.title}
          maxLength={120}
          placeholder="Roadmap review with Acme"
        />
        <Switch label="Set a start and end time" checked={draft.timed} onCheckedChange={(v) => set("timed", v)} />
        {draft.timed ? (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <DateField label="Start date" value={draft.startDate} onValueChange={(v) => set("startDate", v)} error={errors.startDate} />
            <DateField label="Start time (Dhaka)" type="time" value={draft.startTime} onValueChange={(v) => set("startTime", v)} error={errors.startTime} />
            <DateField label="End date" value={draft.endDate} onValueChange={(v) => set("endDate", v)} error={errors.endDate} />
            <DateField label="End time (Dhaka)" type="time" value={draft.endTime} onValueChange={(v) => set("endTime", v)} error={errors.endTime} />
            <p className="bb-muted m-0 type-meta sm:col-span-2">Guests can come in 10 minutes before the start. The meeting closes for everyone at the end time, with a warning 5 minutes before.</p>
          </div>
        ) : (
          <p className="bb-muted m-0 type-meta">Without times the link stays open until you end the meeting.</p>
        )}
        <Switch label="Require a password" checked={draft.hasPassword} onCheckedChange={(v) => set("hasPassword", v)} />
        {draft.hasPassword ? (
          <div className="flex items-end gap-2">
            <TextField
              className="flex-1"
              label="Password"
              value={draft.password}
              onValueChange={(v) => {
                set("password", v);
                if (errors.password) setErrors((e) => ({ ...e, password: draftErrors({ ...draft, password: v }).password }));
              }}
              error={errors.password}
              inputClassName="bb-mono"
              autoComplete="off"
              spellCheck={false}
            />
            <Button icon={RefreshCw} aria-label="Make a new password" title="Make a new password" onClick={() => set("password", generatePassword())}>
              New
            </Button>
          </div>
        ) : null}
        <Switch label="Anyone with the link can join" checked={draft.anyone} onCheckedChange={(v) => set("anyone", v)} />
        {!draft.anyone ? <p className="bb-muted m-0 type-meta">Guests wait in a lobby. You let each one in from the meeting.</p> : null}
        <Switch label="Guests can use the chat" checked={draft.guestChat} onCheckedChange={(v) => set("guestChat", v)} />
        <Switch label="Guests join with their microphone off" checked={draft.joinMuted} onCheckedChange={(v) => set("joinMuted", v)} />
        <Select label="Most people in the room" value={String(draft.maxPeople)} onChange={(e) => set("maxPeople", Number(e.target.value))} options={GUEST_PEOPLE_OPTIONS.map((n) => ({ value: String(n), label: `${n} people` }))} />
        {failed ? (
          <Alert tone="danger" title="Could not create the meeting">
            {failed}
          </Alert>
        ) : null}
      </div>
    </Modal>
  );
}
