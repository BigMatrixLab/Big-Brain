"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { AudioLines, BellOff, Headphones, Info, Keyboard, Lock, Mic, MicOff, Music2, Radio, SlidersHorizontal, Square, TriangleAlert, Video, Volume2, type LucideIcon } from "lucide-react";
import { Button, Panel, Select, SettingRow, useToast } from "@big-brain/ui";
import { getComputerKind, setComputerKind, type ComputerKind } from "../lib/device";
import { LevelMeter, getCamera, getMic } from "../lib/media";
import { setPrefs, useVoicePrefs } from "../lib/prefs";
import { audioContext } from "../lib/sounds";
import { MediaView } from "./media-view";
import { useVoice } from "./voice-provider";

/*
 * Settings > Voice and video: devices, a microphone test with the sensitivity
 * line, noise suppression, echo cancellation, join muted, sounds,
 * camera preview and Do not disturb. Everything but Do not disturb stays on this
 * device. The microphone and camera open only when asked.
 */

function useDevices(kind: MediaDeviceKind, refresh: number) {
  const [list, setList] = useState<MediaDeviceInfo[]>([]);
  useEffect(() => {
    if (typeof navigator === "undefined" || !navigator.mediaDevices?.enumerateDevices) return;
    void navigator.mediaDevices
      .enumerateDevices()
      .then((all) => setList(all.filter((d) => d.kind === kind)))
      .catch(() => setList([]));
  }, [kind, refresh]);
  return list;
}

const BARS = 40;

function MicTest({ onDevices }: { onDevices: () => void }) {
  const prefs = useVoicePrefs();
  const { toast } = useToast();
  const [level, setLevel] = useState<number | null>(null);
  const stop = useRef<(() => void) | null>(null);
  useEffect(() => () => stop.current?.(), []);

  const start = async () => {
    const ctx = audioContext();
    try {
      const track = await getMic(prefs, "voice");
      onDevices();
      if (!ctx) return;
      const meter = new LevelMeter(track, ctx);
      const t = setInterval(() => setLevel(meter.level()), 80);
      stop.current = () => {
        clearInterval(t);
        meter.close();
        track.stop();
        setLevel(null);
        stop.current = null;
      };
    } catch {
      toast({ title: "Allow the microphone for Big Brain in your browser, then test again.", tone: "danger" });
    }
  };

  const on = level ?? 0;
  const sending = level !== null && on >= prefs.sensitivity;
  const state = level === null ? "Standby" : sending ? "Sending" : "Too quiet";
  return (
    <Panel title="Microphone test" icon={Mic} headingLevel={3} meta={level === null ? "Not testing" : sending ? "Sending now" : "Too quiet to send"}>
      <div className="flex flex-col gap-3">
        {/* One bar is both the level meter and the sensitivity control: drag the line (or use the arrow keys). */}
        <div className="bb-vc-testrow">
          <span className={`bb-vc-state${level === null ? "" : sending ? " is-on" : " is-low"}`} role="status">
            <small>Input</small>
            {state}
          </span>
          <div className="bb-vc-meter" role="meter" aria-label="Input level" aria-valuemin={0} aria-valuemax={100} aria-valuenow={on}>
            {Array.from({ length: BARS }, (_, i) => {
              const at = ((i + 1) / BARS) * 100;
              return <i key={i} className={`${at <= on ? "on" : ""}${at < prefs.sensitivity ? " below" : ""}`} />;
            })}
            <input
              type="range"
              className="bb-vc-meter__range"
              min={0}
              max={100}
              step={1}
              value={prefs.sensitivity}
              aria-label="Input sensitivity"
              aria-valuetext={`${prefs.sensitivity}%`}
              aria-describedby="vc-sens-hint"
              onChange={(e) => setPrefs({ sensitivity: Number(e.currentTarget.value) })}
            />
          </div>
          <span className="bb-vc-sensval" aria-hidden>
            <small>Line</small>
            {prefs.sensitivity}%
          </span>
          {level === null ? (
            <Button size="sm" icon={Mic} onClick={() => void start()}>
              Test
            </Button>
          ) : (
            <Button size="sm" icon={Square} onClick={() => stop.current?.()}>
              Stop
            </Button>
          )}
        </div>
        <Hint id="vc-sens-hint" icon={SlidersHorizontal}>
          Say something. Others hear you only above the line. Drag it left to pick up quieter speech, right to ignore more background.
        </Hint>
      </div>
    </Panel>
  );
}

/** A short note: in FUI a HUD readout line (icon chip, condensed uppercase type, a marker on the left). */
function Hint({ icon: Icon, tone, id, children }: { icon: LucideIcon; tone?: "attention"; id?: string; children: ReactNode }) {
  return (
    <p id={id} className={`bb-vc-hint m-0${tone ? ` is-${tone}` : ""}`}>
      <Icon className="bb-ico" aria-hidden />
      <span>{children}</span>
    </p>
  );
}
function CameraPreview() {
  const prefs = useVoicePrefs();
  const [stream, setStream] = useState<MediaStream | null>(null);
  useEffect(() => () => stream?.getTracks().forEach((t) => t.stop()), [stream]);
  return (
    <div className="bb-vc-campv w-full">
      {stream ? <MediaView stream={stream} label="Your camera preview" /> : null}
      <span className="bb-vc-word bb-vc-dglass">
        <Lock className="bb-ico" aria-hidden />
        Preview, only you see this
      </span>
      <div className="absolute top-2.5 right-2.5">
        <Button size="sm" icon={Video} onClick={() => (stream ? setStream(null) : void getCamera(prefs).then((t) => setStream(new MediaStream([t]))).catch(() => undefined))}>
          {stream ? "Stop preview" : "Show preview"}
        </Button>
      </div>
    </div>
  );
}

export function VoiceSettings() {
  const prefs = useVoicePrefs();
  const { status, setDoNotDisturb } = useVoice();
  const [refresh, setRefresh] = useState(0);
  const [computer, setComputer] = useState<ComputerKind>("auto");
  useEffect(() => setComputer(getComputerKind()), []);
  const mics = useDevices("audioinput", refresh);
  const speakers = useDevices("audiooutput", refresh);
  const cameras = useDevices("videoinput", refresh);
  const options = (list: MediaDeviceInfo[], fallback: string) => [{ value: "", label: "System default" }, ...list.filter((d) => d.deviceId && d.deviceId !== "default").map((d, i) => ({ value: d.deviceId, label: d.label || `${fallback} ${i + 1}` }))];

  // Panels stacked like the other settings sections, one topic each; switches are setting rows with a short line of help.
  return (
    <div className="flex flex-col gap-5">
      <Panel title="Devices" icon={Headphones} headingLevel={3} meta="Kept on this device">
        {/* Compact: the three pickers stacked on the left, the camera preview beside them. */}
        <div className="bb-vc-devices grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_340px]">
          <div className="flex min-w-0 flex-col gap-3">
            <Select label="Microphone" value={prefs.micId} onChange={(e) => setPrefs({ micId: e.target.value })} options={options(mics, "Microphone")} />
            <Select label="Speaker" value={prefs.speakerId} onChange={(e) => setPrefs({ speakerId: e.target.value })} options={options(speakers, "Speaker")} />
            <Select label="Camera, off when joining" value={prefs.cameraId} onChange={(e) => setPrefs({ cameraId: e.target.value })} options={options(cameras, "Camera")} />
            <Select
              label="This computer is shown as"
              value={computer === "desktop" ? "desktop" : "laptop"}
              onChange={(e) => {
                const next: ComputerKind = e.target.value === "desktop" ? "desktop" : "laptop";
                setComputer(next);
                setComputerKind(next);
              }}
              options={[
                { value: "laptop", label: "Laptop" },
                { value: "desktop", label: "Desktop PC" },
              ]}
            />
            <Hint icon={Info}>Speaker choice works in Chrome and Edge. Other browsers use the system speaker. The name of this computer in a room changes the next time you join.</Hint>
          </div>
          <CameraPreview />
        </div>
      </Panel>
      <MicTest onDevices={() => setRefresh((n) => n + 1)} />
      <Panel title="How you talk" icon={AudioLines} headingLevel={3}>
        <div className="flex flex-col gap-4">
          <div className="flex flex-col gap-3">
            <SettingRow icon={SlidersHorizontal} title="Noise suppression" description="The browser's filter for background noise." checked={prefs.noiseSuppression} onCheckedChange={(on) => setPrefs({ noiseSuppression: on })} />
            <SettingRow icon={Radio} title="Echo cancellation" description="Stops your speakers feeding back into your microphone." checked={prefs.echoCancellation} onCheckedChange={(on) => setPrefs({ echoCancellation: on })} />
            <SettingRow icon={MicOff} title="Join muted" description="Open every room with your microphone off." checked={prefs.joinMuted} onCheckedChange={(on) => setPrefs({ joinMuted: on })} />
          </div>
          {/* Shortcuts as key caps. */}
          <p className="bb-vc-hint bb-vc-keys m-0" aria-label="Shortcuts in a room: Ctrl Shift M mutes, Ctrl Shift D deafens.">
            <Keyboard className="bb-ico" aria-hidden />
            <span aria-hidden>In a room</span>
            <span className="bb-vc-keys__set" aria-hidden><kbd className="bb-kbd">Ctrl</kbd><kbd className="bb-kbd">Shift</kbd><kbd className="bb-kbd">M</kbd> Mute</span>
            <span className="bb-vc-keys__set" aria-hidden><kbd className="bb-kbd">Ctrl</kbd><kbd className="bb-kbd">Shift</kbd><kbd className="bb-kbd">D</kbd> Deafen</span>
          </p>
        </div>
      </Panel>
      <Panel title="Calls and sounds" icon={Volume2} headingLevel={3}>
        <div className="flex flex-col gap-3">
          <SettingRow icon={BellOff} title="Do not disturb" description="Direct message calls do not ring you." checked={status?.doNotDisturb ?? false} disabled={!status?.configured} onCheckedChange={(on) => void setDoNotDisturb(on)} />
          <SettingRow icon={Volume2} title="Join and leave sounds" description="A short sound when someone joins or leaves your room." checked={prefs.joinSounds} onCheckedChange={(on) => setPrefs({ joinSounds: on })} />
          <SettingRow icon={Music2} title="Clear Clutter" description="No soundboard sounds from others." checked={prefs.soundboardOff} onCheckedChange={(on) => setPrefs({ soundboardOff: on })} />
          {status && !status.configured ? <Hint icon={TriangleAlert} tone="attention">Voice is not set up yet. These settings apply once it is.</Hint> : null}
        </div>
      </Panel>
    </div>
  );
}