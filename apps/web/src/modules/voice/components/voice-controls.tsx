"use client";

import { Headphones, HeadphoneOff, LogOut, Mic, MicOff, ScreenShare, Video, VideoOff, Volume2, VolumeX } from "lucide-react";
import { Button, cx, useToast } from "@big-brain/ui";
import type { VoiceDevice } from "@big-brain/types";
import { deviceWord } from "../lib/device";
import { myDevice } from "../lib/plan";
import { useVoice } from "./voice-provider";
import { useCanShareScreen } from "../lib/use-can-share-screen";

/** Room controls shared by the dock ("dock": round buttons on glass) and the media capsule ("media": on dark glass). */
export function VoiceControls({ look, showLabels = false }: { look: "dock" | "media"; showLabels?: boolean }) {
  const { engine, snap, toggleShare } = useVoice();
  const canShare = useCanShareScreen();
  const { toast } = useToast();
  const btn = look === "dock" ? "bb-vc-db" : "bb-vc-rb";
  const camera = !!snap.camera;
  const live = !!snap.sharing;
  const fail = (what: string) => () => toast({ title: `Could not ${what}. Allow it in your browser and try again.`, tone: "danger" });
  return (
    <>
      <button
        type="button"
        className={btn}
        aria-pressed={snap.muted}
        aria-label={snap.muted ? "Unmute microphone" : "Mute microphone"}
        aria-disabled={snap.muted && !engine.canTalk() ? true : undefined}
        title={snap.muted && !engine.canTalk() ? "Only speakers can talk on the stage" : `${snap.muted ? "Unmute" : "Mute"} (Ctrl Shift M)`}
        aria-keyshortcuts="Control+Shift+M"
        onClick={() => engine.setMuted(!snap.muted)}
      >
        {snap.muted ? <MicOff className="bb-ico" aria-hidden /> : <Mic className="bb-ico" aria-hidden />}
      </button>
      <button
        type="button"
        className={btn}
        aria-pressed={snap.deafened}
        aria-label={snap.deafened ? "Undeafen" : "Deafen"}
        title={`${snap.deafened ? "Undeafen" : "Deafen"} (Ctrl Shift D)`}
        aria-keyshortcuts="Control+Shift+D"
        onClick={() => engine.setDeafened(!snap.deafened)}
      >
        {snap.deafened ? <HeadphoneOff className="bb-ico" aria-hidden /> : <Headphones className="bb-ico" aria-hidden />}
      </button>
      <button
        type="button"
        className={btn}
        aria-pressed={camera}
        aria-label={camera ? "Turn camera off" : "Turn camera on"}
        title={camera ? "Turn camera off" : "Turn camera on"}
        onClick={() => void engine.setCamera(!camera).catch(fail("turn the camera on"))}
      >
        {camera ? <Video className="bb-ico" aria-hidden /> : <VideoOff className="bb-ico" aria-hidden />}
      </button>
      {canShare ? (
      <button
        type="button"
        className={cx(btn, showLabels && "bb-vc-pill")}
        aria-pressed={live}
        aria-label={live ? "Stop sharing your screen" : "Share your screen"}
        title={live ? "Stop sharing" : "Share your screen"}
        onClick={toggleShare}
      >
        <ScreenShare className="bb-ico" aria-hidden />
        {showLabels ? <span>{live ? "Stop sharing" : "Share screen"}</span> : null}
      </button>
      ) : null}
      <button
        type="button"
        className={cx(btn, `${btn}--leave`, showLabels && "bb-vc-pill")}
        aria-label="Leave room"
        title="Leave room"
        onClick={() => void engine.leave()}
      >
        <LogOut className="bb-ico" aria-hidden />
        {showLabels ? <span>Leave room</span> : null}
      </button>
    </>
  );
}

/**
 * The two-device rule, on the device whose sound moved: it stays in the room and
 * shows everything, with microphone and sound off, until "Unmute here".
 */
export function SoundElsewhereBanner() {
  const { engine, snap } = useVoice();
  const mine = myDevice(snap.room, snap.deviceId);
  if (!mine?.soundElsewhere) return null;
  const other: VoiceDevice | undefined = snap.room?.devices.find((d) => d.userId === mine.userId && d.deviceId !== mine.deviceId && !d.soundElsewhere);
  const where = other ? deviceWord(other.kind) : "other device";
  const here = `This ${deviceWord(mine.kind)} stays in the room, muted.`;
  // A small chip in the meeting's header (and in the dock): one line, and the one button that matters.
  return (
    <div className="bb-vc-soundchip" role="status" title={here}>
      <VolumeX className="bb-ico" aria-hidden />
      <span className="bb-vc-soundchip__text">
        <span className="bb-vc-soundchip__long">Sound is on your {where} now</span>
        <span className="bb-vc-soundchip__short">Sound on your {where}</span>
        <span className="bb-sr">. {here}</span>
      </span>
      <button type="button" className="bb-vc-soundchip__btn" onClick={() => engine.takeSound()}>
        <Volume2 className="bb-ico" aria-hidden />
        Unmute here
      </button>
    </div>
  );
}
