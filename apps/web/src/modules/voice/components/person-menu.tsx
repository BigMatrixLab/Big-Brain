"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ArrowRightLeft, Hand, History, Mic, MicOff, ScreenShareOff, Shield, UserMinus, UserX, VolumeX } from "lucide-react";
import type { VoiceModerationAction, VoiceRoomSummary } from "@big-brain/types";
import { Button, Select, Slider, Switch, useToast } from "@big-brain/ui";
import { api } from "@/shared/api/client";
import type { RoomPerson } from "../lib/people";
import { setPrefs, useVoicePrefs, volumeFor } from "../lib/prefs";
import { PersonCard } from "./person-card";
import { useVoice } from "./voice-provider";
import { useStageAction } from "./voice-stage";

/*
 * A person's menu, from their card or row: volume (0 to 200%) and Mute for me for
 * everyone; the moderator group (Mute for the room, Stop screen share, Move, Remove) for Admins, Superadmins and the
 * project's lead in meeting rooms, and Superadmins in DM calls (no Move), saved to the audit log by the server.
 */
export function PersonMenu({
  p,
  at,
  canModerate,
  onClose,
}: {
  p: RoomPerson;
  at: { x: number; y: number };
  canModerate: boolean;
  onClose: () => void;
}) {
  const { engine, snap } = useVoice();
  const prefs = useVoicePrefs();
  const { toast } = useToast();
  const ref = useRef<HTMLDivElement>(null);
  const [rooms, setRooms] = useState<VoiceRoomSummary[] | null>(null);
  const [moveTo, setMoveTo] = useState("");
  const roomId = snap.roomId ?? "";
  const first = p.person.name.split(" ")[0] ?? p.person.name;
  const mutedForMe = prefs.mutedForMe.includes(p.person.id);
  const stage = useStageAction(roomId);
  const onStage = !!snap.room?.stage;

  useEffect(() => {
    ref.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    const onDown = (e: PointerEvent) => !ref.current?.contains(e.target as Node) && onClose();
    window.addEventListener("keydown", onKey);
    window.addEventListener("pointerdown", onDown);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("pointerdown", onDown);
    };
  }, [onClose]);

  // Moving is only between meeting rooms; a DM call has nowhere to move people to.
  const inMeetingRoom = snap.room?.kind === "lounge";
  const sharing = p.liveDevices.length > 0;
  const moderate = async (action: VoiceModerationAction, toRoomId?: string) => {
    try {
      await api.voice.moderate(roomId, action, p.person.id, toRoomId);
      const done = {
        mute: `${p.person.name} is muted for the room`,
        disconnect: `${p.person.name} was removed from the ${inMeetingRoom ? "room" : "call"}`,
        move: `${p.person.name} was moved`,
        stop_share: `${p.person.name}'s screen share was stopped`,
      }[action];
      toast({ title: done, description: "Saved to the audit log." });
      onClose();
    } catch (e) {
      toast({ title: e instanceof Error ? e.message : "That did not work. Try again.", tone: "danger" });
    }
  };

  const left = Math.min(Math.max(8, at.x), (typeof window === "undefined" ? 1200 : window.innerWidth) - 316);
  const top = Math.min(Math.max(8, at.y), (typeof window === "undefined" ? 800 : window.innerHeight) - 480);
  // On <body>, so it is placed against the window and stays above the phone's tab bar (a bottom sheet there).
  return createPortal(
    <div ref={ref} className="bb-vc-menu" role="dialog" aria-label={p.person.name} tabIndex={-1} style={{ left, top }}>
      <PersonCard p={p} size="menu" />
      {!p.isMe ? (
        <>
          <Slider
            label={`Volume for ${p.person.name}`}
            min={0}
            max={200}
            step={5}
            value={volumeFor(prefs, p.person.id)}
            onValueChange={(v) => setPrefs({ volumes: { ...prefs.volumes, [p.person.id]: v } })}
            hint={`${volumeFor(prefs, p.person.id)}%`}
          />
          <div className="bb-vc-mi">
            <VolumeX className="bb-ico" aria-hidden />
            <span className="bb-vc-mi__t">
              Mute for me
              <small>Only you stop hearing {first}</small>
            </span>
            <Switch
              aria-label={`Mute ${first} for me`}
              checked={mutedForMe}
              onCheckedChange={(on) => {
                setPrefs({ mutedForMe: on ? [...prefs.mutedForMe, p.person.id] : prefs.mutedForMe.filter((id) => id !== p.person.id) });
                engine.refreshPlan();
              }}
            />
          </div>
        </>
      ) : null}
      {canModerate && !p.isMe ? (
        <>
          <div className="bb-vc-menu__sep" />
          <div className="bb-vc-menu__group">
            <Shield className="bb-ico" aria-hidden />
            Moderator
          </div>
          {onStage && !p.speaker ? (
            <button type="button" className="bb-vc-mi" onClick={() => void stage("invite", p.person.id, ` can speak now`).then(onClose)}>
              <Mic className="bb-ico" aria-hidden />
              <span className="bb-vc-mi__t">
                Let speak
                <small>{first} can unmute on the stage</small>
              </span>
            </button>
          ) : null}
          {onStage && p.speaker ? (
            <button type="button" className="bb-vc-mi" onClick={() => void stage("audience", p.person.id, ` is listening now`).then(onClose)}>
              <UserMinus className="bb-ico" aria-hidden />
              <span className="bb-vc-mi__t">
                Move to the audience
                <small>{first} is muted and listens</small>
              </span>
            </button>
          ) : null}
          {p.handUp ? (
            <button type="button" className="bb-vc-mi" onClick={() => void stage("lower", p.person.id).then(onClose)}>
              <Hand className="bb-ico" aria-hidden />
              <span className="bb-vc-mi__t">Lower hand</span>
            </button>
          ) : null}
          <button type="button" className="bb-vc-mi" onClick={() => void moderate("mute")}>
            <MicOff className="bb-ico" aria-hidden />
            <span className="bb-vc-mi__t">
              Mute for the room
              <small>{first} can unmute</small>
            </span>
          </button>
          {sharing ? (
            <button type="button" className="bb-vc-mi" onClick={() => void moderate("stop_share")}>
              <ScreenShareOff className="bb-ico" aria-hidden />
              <span className="bb-vc-mi__t">
                Stop screen share
                <small>{first} can share again</small>
              </span>
            </button>
          ) : null}
          {!inMeetingRoom ? null : rooms === null ? (
            <button type="button" className="bb-vc-mi" onClick={() => void api.voice.lounges().then(setRooms).catch(() => setRooms([]))}>
              <ArrowRightLeft className="bb-ico" aria-hidden />
              <span className="bb-vc-mi__t">Move to another room</span>
            </button>
          ) : (
            <div className="bb-vc-move">
              <Select
                label="Move to"
                placeholder="Choose a lounge"
                value={moveTo}
                onChange={(e) => setMoveTo(e.target.value)}
                options={rooms.filter((r) => r.enabled && r.roomId !== roomId).map((r) => ({ value: r.roomId, label: r.name }))}
              />
              <Button variant="secondary" icon={ArrowRightLeft} disabled={!moveTo} onClick={() => void moderate("move", moveTo)}>
                Move {first}
              </Button>
            </div>
          )}
          <button type="button" className="bb-vc-mi bb-vc-mi--danger" onClick={() => void moderate("disconnect")}>
            <UserX className="bb-ico" aria-hidden />
            <span className="bb-vc-mi__t">
              Remove from {inMeetingRoom ? "the room" : "the call"}
              <small>{first} can join again</small>
            </span>
          </button>
          <div className="bb-vc-menu__foot">
            <History className="bb-ico" aria-hidden />
            Moderator actions are saved to the audit log.
          </div>
        </>
      ) : null}
    </div>,
    document.body,
  );
}
