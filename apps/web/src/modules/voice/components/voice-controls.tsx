"use client";

import { Headphones, HeadphoneOff, LogOut, Mic, MicOff, ScreenShare, Video, VideoOff, Volume2, VolumeX } from "lucide-react";
import { Button, cx, useToast } from "@big-brain/ui";
import type { VoiceDevice } from "@big-brain/types";
import { deviceWord } from "../lib/device";
import { myDevice } from "../lib/plan";
import { useVoice } from "./voice-provider";

/** Room controls shared by the dock ("dock": round buttons on glass) and the media capsule ("media": on dark glass). */
export function VoiceControls({ look, showLabels = false }: { look: "dock" | "media"; showLabels?: boolean }) {
  const { engine, snap, setGoLiveOpen } = useVoice();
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
      <button
        type="button"
        className={cx(btn, showLabels && "bb-vc-pill")}
        aria-pressed={live}
        aria-label={live ? "Stop streaming" : "Go live"}
        title={live ? "Stop streaming" : "Go live"}
        onClick={() => (live ? void engine.stopLive() : setGoLiveOpen(true))}
      >
        <ScreenShare className="bb-ico" aria-hidden />
        {showLabels ? <span>{live ? "Stop streaming" : "Go live"}</span> : null}
      </button>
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
  return (
    <div className="bb-vc-banner" role="status">
      <div>
        <VolumeX className="bb-ico" aria-hidden />
        <span>
          <b>Sound is on your {where} now</b>
          <small>This {deviceWord(mine.kind)} stays in the room, muted.</small>
        </span>
      </div>
      <Button variant="solid" icon={Volume2} onClick={() => engine.takeSound()}>
        Unmute here
      </Button>
    </div>
  );
}
