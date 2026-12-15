"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { CircleCheck, Clock, Copy, Ellipsis, KeyRound, Mail, PhoneOff, Link as LinkIcon, Plus, RefreshCw, RotateCcw, Trash2, Video } from "lucide-react";
import { formatDateTime } from "@big-brain/shared";
import type { GuestMeeting } from "@big-brain/types";
import { Button, EmptyState, LoadingRegion, Menu, Modal, Panel, Skeleton, StatusTag, useToast } from "@big-brain/ui";
import { api } from "@/shared/api/client";
import { useResource } from "@/shared/data/use-resource";
import { routes } from "@/shared/nav/routes";
import { useViewer } from "@/shared/session/viewer";
import { absoluteLink, inviteText } from "../lib/guest-meeting-form";
import { GuestMeetingDialog, useCopy } from "./guest-meeting-dialog";
import { ChangePasswordDialog, InviteDialog, NewLinkDialog } from "./guest-meeting-manage";

export interface GuestMeetingsSectionProps {
  /** Opens the dialog from outside (the page header's button). */
  creating: boolean;
  onCreatingChange: (open: boolean) => void;
}

/** The viewer's guest meetings (a Superadmin sees everyone's), with the link at hand. */
export function GuestMeetingsSection({ creating, onCreatingChange }: GuestMeetingsSectionProps) {
  const router = useRouter();
  const list = useResource(() => api.guestMeetings.list(), []);
  const { can } = useViewer();
  return (
    <>
      <Panel
        title="Guest meetings"
        headingLevel={2}
        icon={LinkIcon}
        meta="For people outside Big Brain"
        actions={<Button size="sm" icon={Plus} aria-label="New guest meeting" title="New guest meeting" onClick={() => onCreatingChange(true)} />}
      >
        {list.status === "loading" ? (
          <LoadingRegion label="Loading guest meetings" className="flex flex-col gap-3">
            <Skeleton shape="block" height={48} />
            <Skeleton width="40%" />
          </LoadingRegion>
        ) : list.status === "error" ? (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p role="alert" className="m-0 type-ui text-danger">
              Could not load guest meetings. {list.error.message}
            </p>
            <Button size="sm" icon={RotateCcw} onClick={list.reload}>
              Retry
            </Button>
          </div>
        ) : list.data.length === 0 ? (
          <EmptyState
            icon={LinkIcon}
            title="No guest meetings yet"
            action={
              <Button icon={Plus} onClick={() => onCreatingChange(true)}>
                New guest meeting
              </Button>
            }
          >
            Make a link for clients or partners. They join with a name and an optional password, no account needed.
          </EmptyState>
        ) : (
          <ul className="m-0 flex list-none flex-col gap-3 p-0">
            {list.data.map((m) => (
              <GuestMeetingRow key={m.id} meeting={m} onChanged={list.reload} onOpen={() => router.push(routes.voice(m.id))} />
            ))}
          </ul>
        )}
        {can("superadmin") ? <UsageLine /> : null}
      </Panel>
      <GuestMeetingDialog open={creating} onClose={() => onCreatingChange(false)} onCreated={() => list.reload()} onOpenRoom={(m) => router.push(routes.voice(m.id))} />
    </>
  );
}

/** Superadmin only: this month's guest calls against the free video allowance (decision 0016). */
function UsageLine() {
  const usage = useResource(() => api.guestMeetings.usage(), []);
  if (usage.status !== "ready") return null;
  const u = usage.data;
  return (
    <p className="bb-muted m-0 mt-4 border-t border-separator pt-3 type-meta">
      This month: {u.meetings} {u.meetings === 1 ? "meeting" : "meetings"}, {u.hours} hours, about {u.estimatedGb} GB of {u.freeGb} GB free.
    </p>
  );
}

function StateTag({ meeting }: { meeting: GuestMeeting }) {
  if (meeting.state === "ended") return <StatusTag tone="neutral" icon={PhoneOff}>Ended</StatusTag>;
  if (meeting.state === "upcoming") return <StatusTag tone="amber" icon={Clock}>Upcoming</StatusTag>;
  return <StatusTag tone="done" icon={CircleCheck}>Open</StatusTag>;
}

function GuestMeetingRow({ meeting, onChanged, onOpen }: { meeting: GuestMeeting; onChanged: () => void; onOpen: () => void }) {
  const { toast } = useToast();
  const copy = useCopy();
  const [ending, setEnding] = useState(false);
  const [removing, setRemoving] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [dialog, setDialog] = useState<"password" | "link" | "invite" | null>(null);
  const link = absoluteLink(meeting.joinUrl, window.location.origin);
  const ended = meeting.state === "ended";

  const remove = async () => {
    setRemoving(true);
    try {
      await api.guestMeetings.remove(meeting.id);
      onChanged();
      toast({ title: `Deleted ${meeting.title}`, description: ended ? undefined : "It was ended for everyone first." });
    } catch (e) {
      toast({ title: e instanceof Error ? e.message : "Could not delete the meeting.", tone: "danger" });
      setRemoving(false);
    }
  };

  const end = async () => {
    setEnding(true);
    try {
      await api.guestMeetings.end(meeting.id);
      onChanged();
    } catch (e) {
      toast({ title: e instanceof Error ? e.message : "Could not end the meeting.", tone: "danger" });
    } finally {
      setEnding(false);
    }
  };

  return (
    <li className="flex flex-wrap items-center justify-between gap-3 border-t border-separator pt-3 first:border-t-0 first:pt-0">
      <div className="flex min-w-0 flex-col gap-1">
        <span className="flex flex-wrap items-center gap-2">
          <span className="type-ui font-semibold">{meeting.title}</span>
          <StateTag meeting={meeting} />
        </span>
        <span className="bb-muted type-meta">
          {meeting.startsAt ? `Starts ${formatDateTime(meeting.startsAt)}` : "No start time"}
          {meeting.endsAt ? ` · Ends ${formatDateTime(meeting.endsAt)}` : " · Open until you end it"}
          {meeting.password ? " · Password" : " · No password"}
          {meeting.accessMode === "approval" ? " · Lobby" : ""}
        </span>
      </div>
      {/* Phones: Open room, Copy invite and a More menu on one row. */}
      <div className="flex w-full min-w-0 items-center gap-2 sm:hidden">
        {ended ? null : (
          <>
            <Button size="sm" variant="solid" icon={Video} onClick={onOpen}>
              Open room
            </Button>
            <Button size="sm" icon={Copy} onClick={() => copy(inviteText(meeting, link), "Invite")}>
              Copy invite
            </Button>
          </>
        )}
        <Menu
          label="More actions"
          align="end"
          items={[
            ...(ended
              ? []
              : [
                  { id: "link", label: "Copy link", icon: Copy, onSelect: () => copy(link, "Link") },
                  { id: "email", label: "Invite by email", icon: Mail, onSelect: () => setDialog("invite") },
                  { id: "password", label: "Password", icon: KeyRound, onSelect: () => setDialog("password") },
                  { id: "new", label: "New link", icon: RefreshCw, onSelect: () => setDialog("link") },
                  { id: "end", label: "End meeting", icon: PhoneOff, onSelect: () => void end() },
                ]),
            { id: "delete", label: "Delete", icon: Trash2, onSelect: () => setConfirming(true) },
          ]}
          trigger={
            <Button size="sm" icon={Ellipsis} aria-label="More actions" className="ml-auto">
              <span className="max-[400px]:hidden">More</span>
            </Button>
          }
        />
      </div>
      <div className="hidden flex-wrap gap-2 sm:flex">
      {ended ? null : (
        <>
          <Button size="sm" icon={Copy} onClick={() => copy(inviteText(meeting, link), "Invite")}>
            Copy invite
          </Button>
          <Button size="sm" icon={Copy} onClick={() => copy(link, "Link")}>
            Copy link
          </Button>
          <Button size="sm" icon={Mail} onClick={() => setDialog("invite")}>
            Invite by email
          </Button>
          <Button size="sm" icon={KeyRound} onClick={() => setDialog("password")}>
            Password
          </Button>
          <Button size="sm" icon={RefreshCw} onClick={() => setDialog("link")}>
            New link
          </Button>
          <Button size="sm" variant="solid" icon={Video} onClick={onOpen}>
            Open room
          </Button>
          <Button size="sm" icon={PhoneOff} busy={ending} busyLabel="Ending..." onClick={() => void end()}>
            End meeting
          </Button>
        </>
      )}
        <Button size="sm" icon={Trash2} busy={removing} busyLabel="Deleting..." onClick={() => setConfirming(true)}>
          Delete
        </Button>
      </div>
      <Modal
        open={confirming}
        onClose={() => setConfirming(false)}
        role="alertdialog"
        icon={Trash2}
        title="Delete this guest meeting?"
        footer={
          <>
            <Button variant="secondary" onClick={() => setConfirming(false)}>
              Keep meeting
            </Button>
            <Button
              variant="danger"
              icon={Trash2}
              onClick={() => {
                setConfirming(false);
                void remove();
              }}
            >
              Delete meeting
            </Button>
          </>
        }
      >
        <p className="m-0">{ended ? "It leaves your list. The link already stopped working." : "It ends for everyone in the room now, and the link stops working."}</p>
      </Modal>
      {ended ? null : (
        <>
          <ChangePasswordDialog meeting={meeting} open={dialog === "password"} onClose={() => setDialog(null)} onChanged={onChanged} />
          <NewLinkDialog meeting={meeting} open={dialog === "link"} onClose={() => setDialog(null)} onChanged={onChanged} />
          <InviteDialog meeting={meeting} open={dialog === "invite"} onClose={() => setDialog(null)} />
        </>
      )}
    </li>
  );
}
