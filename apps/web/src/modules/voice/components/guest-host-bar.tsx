"use client";

import { useEffect, useState } from "react";
import { ChevronDown, ChevronUp, Copy, PhoneOff, Clock, MicOff, Pin, CircleCheck, X, UserX, Users } from "lucide-react";
import type { GuestControlInput, GuestMeeting, GuestWaiting, VoiceRoomState } from "@big-brain/types";
import { Button, Switch, useToast } from "@big-brain/ui";
import { api } from "@/shared/api/client";
import { absoluteLink, inviteText } from "../lib/guest-meeting-form";
import { useCopy } from "./guest-meeting-dialog";

const POLL_MS = 3000;

/**
 * The host's strip in a guest meeting's room (decision 0021): the invite, who waits to be let in, the meeting-wide
 * switches, and each person's controls. Shown to the host, Superadmins and co-hosts; the server checks every action.
 */
export function GuestHostBar({ roomId, room, myId }: { roomId: string; room: VoiceRoomState; myId: string }) {
  const { toast } = useToast();
  const copy = useCopy();
  const [meeting, setMeeting] = useState<GuestMeeting | null>(null);
  const [waiting, setWaiting] = useState<GuestWaiting[]>([]);
  const [ending, setEnding] = useState(false);
  const [open, setOpen] = useState(false);
  const controls = room.guest;
  const isHost = controls?.hostId === myId;

  useEffect(() => {
    let live = true;
    // Staff read the meeting (link and password); a co-host guest cannot, and just sees the controls.
    api.guestMeetings.get(roomId).then((m) => live && setMeeting(m), () => undefined);
    return () => {
      live = false;
    };
  }, [roomId]);

  const lobby = meeting ? meeting.accessMode === "approval" : true;
  useEffect(() => {
    if (!lobby) return;
    let live = true;
    const load = () => api.guestMeetings.waiting(roomId).then((w) => live && setWaiting(w), () => undefined);
    void load();
    const t = setInterval(load, POLL_MS);
    return () => {
      live = false;
      clearInterval(t);
    };
  }, [lobby, roomId]);

  const fail = (e: unknown, fallback: string) => toast({ title: e instanceof Error && e.message ? e.message : fallback, tone: "danger" });

  const control = async (input: GuestControlInput) => {
    try {
      await api.guestMeetings.control(roomId, input);
      if (input.action === "admit_all") setWaiting([]);
    } catch (e) {
      fail(e, "Could not change that. Try again.");
    }
  };

  const decide = async (guest: GuestWaiting, decision: "admit" | "deny") => {
    try {
      setWaiting(await api.guestMeetings.decide(roomId, guest.guestId, decision));
    } catch (e) {
      fail(e, "Could not answer that guest.");
    }
  };

  const mute = async (userId: string) => {
    try {
      await api.voice.moderate(roomId, "mute", userId);
    } catch (e) {
      fail(e, "Could not mute them.");
    }
  };
  const remove = async (userId: string) => {
    try {
      await api.voice.moderate(roomId, "disconnect", userId);
    } catch (e) {
      fail(e, "Could not remove them.");
    }
  };

  const end = async () => {
    setEnding(true);
    try {
      await api.guestMeetings.end(roomId);
      toast({ title: "Meeting ended for everyone", tone: "success" });
    } catch (e) {
      fail(e, "Could not end the meeting.");
    } finally {
      setEnding(false);
    }
  };

  const link = meeting ? absoluteLink(meeting.joinUrl, window.location.origin) : null;
  const others = room.people.filter((p) => p.id !== myId);
  const Chevron = open ? ChevronUp : ChevronDown;
  return (
    <section aria-label="Guest meeting controls" className="flex flex-col gap-2 border-b border-separator px-3 py-2">
      <div className="flex flex-wrap items-center gap-2">
        <span className="bb-label">Guest meeting</span>
        {meeting && link ? (
          <>
            <Button size="sm" icon={Copy} onClick={() => copy(link, "Link")}>
              Copy link
            </Button>
            <Button size="sm" icon={Copy} onClick={() => copy(inviteText(meeting, link), "Invite")}>
              Copy invite
            </Button>
          </>
        ) : null}
        <Button size="sm" icon={MicOff} onClick={() => void control({ action: "mute_all" })}>
          Mute all
        </Button>
        <Button size="sm" icon={Users} aria-expanded={open} onClick={() => setOpen((o) => !o)}>
          Manage meeting
          <Chevron className="bb-ico" aria-hidden />
        </Button>
        <Button size="sm" icon={PhoneOff} busy={ending} busyLabel="Ending..." onClick={() => void end()}>
          End for everyone
        </Button>
      </div>

      {waiting.length > 0 ? (
        <div className="flex flex-col gap-1.5">
          <ul className="m-0 flex list-none flex-col gap-1.5 p-0" aria-label="Guests waiting to be let in">
            {waiting.map((w) => (
              <li key={w.guestId} className="flex flex-wrap items-center gap-2">
                <Clock className="bb-ico text-text-muted" aria-hidden />
                <span className="type-ui">
                  <strong>{w.name}</strong> wants to join
                </span>
                <Button size="sm" variant="solid" icon={CircleCheck} aria-label={`Admit ${w.name}`} onClick={() => void decide(w, "admit")}>
                  Admit
                </Button>
                <Button size="sm" icon={UserX} aria-label={`Deny ${w.name}`} onClick={() => void decide(w, "deny")}>
                  Deny
                </Button>
              </li>
            ))}
          </ul>
          {waiting.length > 1 ? (
            <div>
              <Button size="sm" icon={CircleCheck} onClick={() => void control({ action: "admit_all" })}>
                Admit all {waiting.length}
              </Button>
            </div>
          ) : null}
        </div>
      ) : null}

      {open && controls ? (
        <div className="flex flex-col gap-3 pt-1">
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <Switch label="Lock the meeting (no new guests)" checked={controls.locked} onCheckedChange={(on) => void control({ action: "lock", on })} />
            <Switch label="Everyone can share their screen" checked={!controls.shareHostOnly} onCheckedChange={(allowed) => void control({ action: "switch", name: "share", allowed })} />
            <Switch label="Chat" checked={!controls.chatOff} onCheckedChange={(allowed) => void control({ action: "switch", name: "chat", allowed })} />
            <Switch label="Guests can unmute" checked={!controls.guestMicsOff} onCheckedChange={(allowed) => void control({ action: "switch", name: "guestMics", allowed })} />
            <Switch label="Guests can use their camera" checked={!controls.guestCamsOff} onCheckedChange={(allowed) => void control({ action: "switch", name: "guestCams", allowed })} />
          </div>
          {others.length === 0 ? (
            <p className="bb-muted m-0 type-meta">Nobody else is in the meeting yet.</p>
          ) : (
            <ul className="m-0 flex list-none flex-col gap-1.5 p-0" aria-label="People in the meeting">
              {others.map((p) => {
                const spotlit = controls.spotlightId === p.id;
                const coHost = controls.coHosts.includes(p.id);
                const isGuestPerson = p.id.startsWith("gst_");
                const isTheHost = p.id === controls.hostId;
                return (
                  <li key={p.id} className="flex flex-wrap items-center gap-2">
                    <span className="type-ui min-w-32 font-semibold">
                      {p.name}
                      {isTheHost ? <span className="bb-muted font-normal"> (host)</span> : coHost ? <span className="bb-muted font-normal"> (co-host)</span> : null}
                    </span>
                    <Button size="sm" icon={MicOff} aria-label={`Mute ${p.name}`} disabled={isTheHost} onClick={() => void mute(p.id)}>
                      Mute
                    </Button>
                    <Button size="sm" icon={Pin} aria-pressed={spotlit} aria-label={`${spotlit ? "Remove spotlight from" : "Spotlight"} ${p.name}`} onClick={() => void control({ action: "spotlight", userId: spotlit ? null : p.id })}>
                      {spotlit ? "Unspotlight" : "Spotlight"}
                    </Button>
                    {isHost && !isTheHost ? (
                      <Button size="sm" icon={CircleCheck} aria-label={`${coHost ? "Remove co-host from" : "Make co-host"} ${p.name}`} onClick={() => void control({ action: "cohost", userId: p.id, on: !coHost })}>
                        {coHost ? "Remove co-host" : "Make co-host"}
                      </Button>
                    ) : null}
                    {isTheHost ? null : (
                      <>
                        <Button size="sm" icon={X} aria-label={`Remove ${p.name}`} onClick={() => void remove(p.id)}>
                          Remove
                        </Button>
                        {isGuestPerson ? (
                          <Button size="sm" icon={UserX} aria-label={`Remove and block ${p.name}`} onClick={() => void control({ action: "block", userId: p.id })}>
                            Block
                          </Button>
                        ) : null}
                      </>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      ) : null}
    </section>
  );
}
