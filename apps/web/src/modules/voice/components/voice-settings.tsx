"use client";

import { useEffect, useRef, useState } from "react";
import { Keyboard, Lock, Mic, Video } from "lucide-react";
import { Button, SegmentedControl, Select, Slider, Switch, useToast } from "@big-brain/ui";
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
    <section className="bb-vc-sheet" aria-labelledby="vc-test">
      <h3 id="vc-test">
        <Mic className="bb-ico" aria-hidden />
        Microphone test
      </h3>
      <p className="bb-vc-note m-0">Say something. Others hear you only above the line.</p>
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
    </section>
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
        <span className="bb-vc-note">Hold it to talk. On phones, hold the microphone button.</span>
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
    <div className="bb-vc-campv">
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

  return (
    <div className="bb-vc-settings">
      <section className="bb-vc-sheet" aria-labelledby="vc-devices">
        <h3 id="vc-devices">Devices</h3>
        <Select label="Microphone" value={prefs.micId} onChange={(e) => setPrefs({ micId: e.target.value })} options={options(mics, "Microphone")} />
        <Select label="Speaker" value={prefs.speakerId} onChange={(e) => setPrefs({ speakerId: e.target.value })} options={options(speakers, "Speaker")} hint="Chrome and Edge only; other browsers use the system speaker." />
        <Select label="Camera, off when joining" value={prefs.cameraId} onChange={(e) => setPrefs({ cameraId: e.target.value })} options={options(cameras, "Camera")} />
        <CameraPreview />
      </section>
      <MicTest onDevices={() => setRefresh((n) => n + 1)} />
      <section className="bb-vc-sheet" aria-labelledby="vc-input">
        <h3 id="vc-input">How you talk</h3>
        <SegmentedControl
          label="Input mode"
          value={prefs.inputMode}
          onValueChange={(inputMode) => setPrefs({ inputMode })}
          options={[
            { value: "voice", label: "Voice activity" },
            { value: "ptt", label: "Push to talk" },
          ]}
        />
        {prefs.inputMode === "ptt" ? <PttKey /> : null}
        <Switch label="Noise suppression (the browser's filter)" checked={prefs.noiseSuppression} onCheckedChange={(on) => setPrefs({ noiseSuppression: on })} />
        <Switch label="Echo cancellation" checked={prefs.echoCancellation} onCheckedChange={(on) => setPrefs({ echoCancellation: on })} />
        <Switch label="Join muted" checked={prefs.joinMuted} onCheckedChange={(on) => setPrefs({ joinMuted: on })} />
        <p className="bb-vc-note m-0">Shortcuts in a room: Ctrl Shift M mutes, Ctrl Shift D deafens.</p>
      </section>
      <section className="bb-vc-sheet" aria-labelledby="vc-calls">
        <h3 id="vc-calls">Calls and sounds</h3>
        <Switch label="Do not disturb: direct message calls do not ring me" checked={status?.doNotDisturb ?? false} disabled={!status?.configured} onCheckedChange={(on) => void setDoNotDisturb(on)} />
        <Switch label="Join and leave sounds" checked={prefs.joinSounds} onCheckedChange={(on) => setPrefs({ joinSounds: on })} />
        <Switch label="Clear Clutter: no soundboard sounds from others" checked={prefs.soundboardOff} onCheckedChange={(on) => setPrefs({ soundboardOff: on })} />
        {status && !status.configured ? <p className="bb-vc-note m-0">Voice is not set up yet. These settings apply once it is.</p> : null}
      </section>
    </div>
  );
}
