"use client";

import Link from "next/link";
import { CalendarClock, Hand, Megaphone, Mic, UserMinus } from "lucide-react";
import { formatTime } from "@big-brain/shared";
import type { VoiceChannelMeeting, VoiceRoomState, VoiceStageAction } from "@big-brain/types";
import { Button, useToast } from "@big-brain/ui";
import { api } from "@/shared/api/client";
import { routes } from "@/shared/nav/routes";
import type { VoiceEngine } from "../lib/engine";

/** Runs a stage action and says what went wrong, if anything. The new state arrives on the room socket. */
export function useStageAction(roomId: string) {
  const { toast } = useToast();
  return async (action: VoiceStageAction, userId?: string, done?: string) => {
    try {
      await api.voice.stage(roomId, action, userId);
      if (done) toast({ title: done, description: "Saved to the audit log." });
    } catch (e) {
      toast({ tone: "danger", title: e instanceof Error ? e.message : "That did not work. Try again." });
    }
  };
}

/** Raise or lower your own hand. */
export function HandButton({ engine, raised }: { engine: VoiceEngine; raised: boolean }) {
  return (
    <Button icon={Hand} aria-pressed={raised} onClick={() => engine.setHand(!raised)}>
      {raised ? "Lower hand" : "Raise hand"}
    </Button>
  );
}

/** Moderators: turn the stage on or off. */
export function StageButton({ roomId, stage }: { roomId: string; stage: boolean }) {
  const run = useStageAction(roomId);
  return (
    <Button icon={Megaphone} onClick={() => void run(stage ? "end" : "start", undefined, stage ? "Stage ended: everyone can talk" : "Stage started: only speakers can talk")}>
      {stage ? "End stage" : "Start stage"}
    </Button>
  );
}

/**
 * Under the room's head: the stage notice and the raised hands, oldest first. Moderators let people speak or lower
 * their hands from here; everyone sees who is waiting.
 */
export function StageBar({ room, myId, canModerate }: { room: VoiceRoomState; myId: string; canModerate: boolean }) {
  const run = useStageAction(room.roomId);
  const hands = room.hands ?? [];
  if (!room.stage && hands.length === 0) return null;
  const nameOf = (id: string) => room.people.find((p) => p.id === id)?.name ?? "Someone";
  const audience = room.stage && !(room.speakerIds ?? []).includes(myId);
  return (
    <div className="bb-vc-stagebar" role="region" aria-label="Stage">
      {room.stage ? (
        <p className="bb-vc-stagebar__note">
          <Megaphone className="bb-ico" aria-hidden />
          <span>
            <b>Stage is on.</b> Only speakers can talk{audience ? ". You are listening: raise your hand to ask to speak." : "."}
          </span>
        </p>
      ) : null}
      {hands.length > 0 ? (
        <ul className="bb-vc-hands" aria-label={`Hands raised, ${hands.length}`}>
          {hands.map((h) => (
            <li key={h.userId}>
              <Hand className="bb-ico" aria-hidden />
              <span className="bb-vc-hands__name">{h.userId === myId ? "You" : nameOf(h.userId)}</span>
              <span className="bb-vc-hands__at">{formatTime(h.at)}</span>
              {canModerate && h.userId !== myId ? (
                <span className="bb-vc-hands__acts">
                  {room.stage ? (
                    <Button size="sm" variant="solid" icon={Mic} onClick={() => void run("invite", h.userId, `${nameOf(h.userId)} can speak now`)}>
                      Let speak
                    </Button>
                  ) : null}
                  <Button size="sm" variant="ghost" icon={UserMinus} onClick={() => void run("lower", h.userId)}>
                    Lower
                  </Button>
                </span>
              ) : null}
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

/** The meeting held in this voice channel, on now or later today. */
export function MeetingChip({ meeting }: { meeting: VoiceChannelMeeting }) {
  const on = Date.parse(meeting.start) <= Date.now();
  return (
    <Link className="bb-vc-chip bb-vc-chip--meet" href={routes.meeting(meeting.id)}>
      <CalendarClock className="bb-ico" aria-hidden />
      {on ? `${meeting.title}, now` : `${meeting.title}, ${formatTime(meeting.start)}`}
    </Link>
  );
}
