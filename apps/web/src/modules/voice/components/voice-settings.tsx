"use client";

import { useEffect, useRef, useState } from "react";
import { AudioLines, BellOff, Headphones, Keyboard, Lock, Mic, MicOff, Music2, Radio, SlidersHorizontal, Video, Volume2 } from "lucide-react";
import { Button, Panel, SegmentedControl, Select, SettingRow, Slider, useToast } from "@big-brain/ui";
import { LevelMeter, getCamera, getMic } from "../lib/media";
import { keyName, setPrefs, useVoicePrefs } from "../lib/prefs";
import { audioContext } from "../lib/sounds";
import { MediaView } from "./media-view";
import { useVoice } from "./voice-provider";

/*
 * Settings > Voice and video: devices, a microphone test with the sensitivity
 * line, push to talk, noise suppression, echo cancellation, join muted, sounds,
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
  return (
    <Panel title="Microphone test" icon={Mic} headingLevel={3} meta={level === null ? undefined : sending ? "Sending now" : "Too quiet to send"}>
      <div className="flex flex-col gap-4">
      <p className="bb-muted m-0">Say something. Others hear you only above the line.</p>
      <div className="bb-vc-meter" style={{ ["--t" as string]: `${prefs.sensitivity}%` }} role="meter" aria-label="Input level" aria-valuemin={0} aria-valuemax={100} aria-valuenow={on}>
        {Array.from({ length: BARS }, (_, i) => {
          const at = ((i + 1) / BARS) * 100;
          return <i key={i} className={`${at <= on ? "on" : ""}${at < prefs.sensitivity ? " below" : ""}`} />;
        })}
        <span className="bb-vc-meter__th" aria-hidden />
      </div>
      <div className="flex items-center justify-between gap-2">
        <span className="bb-vc-word">{level === null ? "Not testing" : sending ? "Sending now" : "Too quiet to send"}</span>
        {level === null ? (
          <Button size="sm" icon={Mic} onClick={() => void start()}>
            Test microphone
          </Button>
        ) : (
          <Button size="sm" onClick={() => stop.current?.()}>
            Stop test
          </Button>
        )}
      </div>
      <Slider label="Input sensitivity" min={0} max={100} step={1} value={prefs.sensitivity} onValueChange={(v) => setPrefs({ sensitivity: v })} hint="Lower picks up quieter speech; higher ignores more background." />
      </div>
    </Panel>
  );
}

function PttKey() {
  const prefs = useVoicePrefs();
  const [listening, setListening] = useState(false);
  useEffect(() => {
    if (!listening) return;
    const onKey = (e: KeyboardEvent) => {
      e.preventDefault();
      if (e.code !== "Escape") setPrefs({ pttKey: e.code });
      setListening(false);
    };
    window.addEventListener("keydown", onKey, { once: true });
    return () => window.removeEventListener("keydown", onKey);
  }, [listening]);
  return (
    <div className="flex items-center justify-between gap-3">
      <span>
        <b className="block">Push to talk key</b>
        <span className="bb-muted type-meta">Hold it to talk. On phones, hold the microphone button.</span>
      </span>
      <Button size="sm" icon={Keyboard} aria-live="polite" onClick={() => setListening(true)}>
        {listening ? "Press a key" : `Change key: ${keyName(prefs.pttKey)}`}
      </Button>
    </div>
  );
}

function CameraPreview() {
  const prefs = useVoicePrefs();
  const [stream, setStream] = useState<MediaStream | null>(null);
  useEffect(() => () => stream?.getTracks().forEach((t) => t.stop()), [stream]);
  return (
    <div className="bb-vc-campv w-full max-w-md">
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
  const mics = useDevices("audioinput", refresh);
  const speakers = useDevices("audiooutput", refresh);
  const cameras = useDevices("videoinput", refresh);
  const options = (list: MediaDeviceInfo[], fallback: string) => [{ value: "", label: "System default" }, ...list.filter((d) => d.deviceId && d.deviceId !== "default").map((d, i) => ({ value: d.deviceId, label: d.label || `${fallback} ${i + 1}` }))];

  // Panels stacked like the other settings sections, one topic each; switches are setting rows with a short line of help.
  return (
    <div className="flex flex-col gap-5">
      <Panel title="Devices" icon={Headphones} headingLevel={3} meta="Kept on this device">
        <div className="flex flex-col gap-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Select label="Microphone" value={prefs.micId} onChange={(e) => setPrefs({ micId: e.target.value })} options={options(mics, "Microphone")} />
            <Select label="Speaker" value={prefs.speakerId} onChange={(e) => setPrefs({ speakerId: e.target.value })} options={options(speakers, "Speaker")} hint="Chrome and Edge only; other browsers use the system speaker." />
            <Select label="Camera, off when joining" value={prefs.cameraId} onChange={(e) => setPrefs({ cameraId: e.target.value })} options={options(cameras, "Camera")} />
          </div>
          <CameraPreview />
        </div>
      </Panel>
      <MicTest onDevices={() => setRefresh((n) => n + 1)} />
      <Panel title="How you talk" icon={AudioLines} headingLevel={3}>
        <div className="flex flex-col gap-4">
          <SegmentedControl
            label="Input mode"
            value={prefs.inputMode}
            onValueChange={(inputMode) => setPrefs({ inputMode })}
            options={[
              { value: "voice", label: "Voice activity", icon: Mic },
              { value: "ptt", label: "Push to talk", icon: Keyboard },
            ]}
          />
          {prefs.inputMode === "ptt" ? <PttKey /> : null}
          <div className="flex flex-col gap-3">
            <SettingRow icon={SlidersHorizontal} title="Noise suppression" description="The browser's filter for background noise." checked={prefs.noiseSuppression} onCheckedChange={(on) => setPrefs({ noiseSuppression: on })} />
            <SettingRow icon={Radio} title="Echo cancellation" description="Stops your speakers feeding back into your microphone." checked={prefs.echoCancellation} onCheckedChange={(on) => setPrefs({ echoCancellation: on })} />
            <SettingRow icon={MicOff} title="Join muted" description="Open every room with your microphone off." checked={prefs.joinMuted} onCheckedChange={(on) => setPrefs({ joinMuted: on })} />
          </div>
          <p className="bb-muted type-meta m-0">Shortcuts in a room: Ctrl Shift M mutes, Ctrl Shift D deafens.</p>
        </div>
      </Panel>
      <Panel title="Calls and sounds" icon={Volume2} headingLevel={3}>
        <div className="flex flex-col gap-3">
          <SettingRow icon={BellOff} title="Do not disturb" description="Direct message calls do not ring you." checked={status?.doNotDisturb ?? false} disabled={!status?.configured} onCheckedChange={(on) => void setDoNotDisturb(on)} />
          <SettingRow icon={Volume2} title="Join and leave sounds" description="A short sound when someone joins or leaves your room." checked={prefs.joinSounds} onCheckedChange={(on) => setPrefs({ joinSounds: on })} />
          <SettingRow icon={Music2} title="Clear Clutter" description="No soundboard sounds from others." checked={prefs.soundboardOff} onCheckedChange={(on) => setPrefs({ soundboardOff: on })} />
          {status && !status.configured ? <p className="bb-muted type-meta m-0">Voice is not set up yet. These settings apply once it is.</p> : null}
        </div>
      </Panel>
    </div>
  );
}