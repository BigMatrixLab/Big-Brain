"use client";

import { useEffect, useState } from "react";
import { Copy, DoorClosed, Hourglass, UserCheck, UserX } from "lucide-react";
import type { GuestMeeting, GuestWaiting } from "@big-brain/types";
import { Button, useToast } from "@big-brain/ui";
import { api } from "@/shared/api/client";
import { absoluteLink, inviteText } from "../lib/guest-meeting-form";
import { useCopy } from "./guest-meeting-dialog";

const POLL_MS = 3000;

/**
 * The host's strip in a guest meeting's room (decision 0021): copy the invite, see who waits to be let in, and end
 * the meeting for everyone. Shown to the host and Superadmins only; the server checks every action again.
 */
export function GuestHostBar({ roomId }: { roomId: string }) {
  const { toast } = useToast();
  const copy = useCopy();
  const [meeting, setMeeting] = useState<GuestMeeting | null>(null);
  const [waiting, setWaiting] = useState<GuestWaiting[]>([]);
  const [ending, setEnding] = useState(false);

  useEffect(() => {
    let live = true;
    api.guestMeetings.get(roomId).then((m) => live && setMeeting(m), () => undefined);
    return () => {
      live = false;
    };
  }, [roomId]);

  useEffect(() => {
    if (!meeting || meeting.accessMode !== "approval") return;
    let live = true;
    const load = () => api.guestMeetings.waiting(roomId).then((w) => live && setWaiting(w), () => undefined);
    void load();
    const t = setInterval(load, POLL_MS);
    return () => {
      live = false;
      clearInterval(t);
    };
  }, [meeting, roomId]);

  const decide = async (guest: GuestWaiting, decision: "admit" | "deny") => {
    try {
      setWaiting(await api.guestMeetings.decide(roomId, guest.guestId, decision));
    } catch (e) {
      toast({ title: e instanceof Error ? e.message : "Could not answer that guest.", tone: "danger" });
    }
  };

  const end = async () => {
    setEnding(true);
    try {
      await api.guestMeetings.end(roomId);
      toast({ title: "Meeting ended for everyone", tone: "success" });
    } catch (e) {
      toast({ title: e instanceof Error ? e.message : "Could not end the meeting.", tone: "danger" });
    } finally {
      setEnding(false);
    }
  };

  if (!meeting) return null;
  const link = absoluteLink(meeting.joinUrl, window.location.origin);
  return (
    <section aria-label="Guest meeting controls" className="flex flex-col gap-2 border-b border-separator px-3 py-2">
      <div className="flex flex-wrap items-center gap-2">
        <span className="bb-label">Guest meeting</span>
        <Button size="sm" icon={Copy} onClick={() => copy(link, "Link")}>
          Copy link
        </Button>
        <Button size="sm" icon={Copy} onClick={() => copy(inviteText(meeting, link), "Invite")}>
          Copy invite
        </Button>
        <Button size="sm" icon={DoorClosed} busy={ending} busyLabel="Ending..." onClick={() => void end()}>
          End for everyone
        </Button>
      </div>
      {waiting.length > 0 ? (
        <ul className="m-0 flex list-none flex-col gap-1.5 p-0" aria-label="Guests waiting to be let in">
          {waiting.map((w) => (
            <li key={w.guestId} className="flex flex-wrap items-center gap-2">
              <Hourglass className="bb-ico text-text-muted" aria-hidden />
              <span className="type-ui">
                <strong>{w.name}</strong> wants to join
              </span>
              <Button size="sm" variant="solid" icon={UserCheck} aria-label={`Admit ${w.name}`} onClick={() => void decide(w, "admit")}>
                Admit
              </Button>
              <Button size="sm" icon={UserX} aria-label={`Deny ${w.name}`} onClick={() => void decide(w, "deny")}>
                Deny
              </Button>
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}
