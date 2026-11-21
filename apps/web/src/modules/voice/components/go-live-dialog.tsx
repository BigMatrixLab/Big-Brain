"use client";

import { useState } from "react";
import { Columns3, Check, FileText, Monitor, ScreenShare } from "lucide-react";
import type { VoiceShareMode } from "@big-brain/types";
import { Button, Modal, SegmentedControl, Switch, cx, useToast } from "@big-brain/ui";
import { canShareAudio, type ShareSurface } from "../lib/media";
import { useVoice } from "./voice-provider";

const SURFACES: { id: ShareSurface; label: string; hint: string; icon: typeof Monitor }[] = [
  { id: "screen", label: "Screen", hint: "Everything on one display", icon: Monitor },
  { id: "window", label: "Window", hint: "One app, nothing else", icon: Columns3 },
  { id: "tab", label: "Tab", hint: "A browser tab, with its sound", icon: FileText },
];

/** Go live: what to share and how. The browser's own picker opens next. */
export function GoLiveDialog() {
  const { engine, snap, goLiveOpen, setGoLiveOpen } = useVoice();
  const { toast } = useToast();
  const [surface, setSurface] = useState<ShareSurface>("window");
  const [mode, setMode] = useState<VoiceShareMode>("detail");
  const audioOk = canShareAudio();
  const [audio, setAudio] = useState(true);
  const [busy, setBusy] = useState(false);
  const others = Math.max(0, (snap.room?.people.length ?? 1) - 1);
  const close = () => setGoLiveOpen(false);

  const start = async () => {
    setBusy(true);
    try {
      await engine.goLive(surface, mode, audioOk && audio);
      close();
    } catch (e) {
      // Cancelling the browser's picker is not an error worth a toast.
      if (!(e instanceof DOMException && e.name === "NotAllowedError")) toast({ title: "Could not start streaming. Try again, or pick another window.", tone: "danger" });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open={goLiveOpen}
      onClose={close}
      title="Go live"
      icon={ScreenShare}
      className="bb-vc-golive"
      footer={
        <>
          <Button onClick={close}>Cancel</Button>
          <Button variant="solid" icon={ScreenShare} busy={busy} onClick={() => void start()}>
            Go live
          </Button>
        </>
      }
    >
      <p className="bb-vc-note m-0">
        {snap.room ? (snap.room.kind === "channel" ? `#${snap.room.name}` : snap.room.name) : "This room"} · {others} {others === 1 ? "person" : "people"} can watch
      </p>
      <div className="bb-vc-pick" role="radiogroup" aria-label="What to share">
        {SURFACES.map((s) => {
          const Icon = s.icon;
          const on = s.id === surface;
          return (
            <button key={s.id} type="button" role="radio" aria-checked={on} className={cx("bb-vc-pickcard", on && "is-on")} onClick={() => setSurface(s.id)}>
              <b>
                <Icon className="bb-ico" aria-hidden />
                {s.label}
                {on ? (
                  <span className="bb-vc-pickcard__ok" aria-hidden>
                    <Check className="bb-ico" />
                  </span>
                ) : null}
              </b>
              <small>{s.hint}</small>
            </button>
          );
        })}
      </div>
      <div className="bb-vc-rows">
        <div>
          <span>
            <b>Quality</b>
            <span className="bb-vc-note">{mode === "detail" ? "1080p, up to 15 fps, sharp text" : "720p at 30 fps, smoother video"}</span>
          </span>
          <SegmentedControl
            label="Quality"
            size="sm"
            value={mode}
            onValueChange={setMode}
            options={[
              { value: "detail", label: "Text and detail" },
              { value: "motion", label: "Motion" },
            ]}
          />
        </div>
        <div>
          <span>
            <b>Share sound</b>
            <span className="bb-vc-note">{audioOk ? "Chrome and Edge only" : "This browser cannot share sound"}</span>
          </span>
          <Switch aria-label="Share sound" checked={audioOk && audio} disabled={!audioOk} onCheckedChange={setAudio} />
        </div>
      </div>
      <p className="bb-vc-note m-0 mt-3">Your browser asks which {surface === "tab" ? "tab" : surface} next.</p>
    </Modal>
  );
}
