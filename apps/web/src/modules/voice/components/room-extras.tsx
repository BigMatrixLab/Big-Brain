"use client";

import { useEffect, useState } from "react";
import { AudioLines, Gauge } from "lucide-react";
import type { VoiceRoomSummary } from "@big-brain/types";
import { Button, Switch, useToast, type MenuEntry } from "@big-brain/ui";
import { api } from "@/shared/api/client";
import type { ConnectionStats, VideoStats } from "../lib/transport";
import { SOUNDBOARD } from "../lib/sounds";
import { setPrefs, useVoicePrefs } from "../lib/prefs";
import { SoundboardClips } from "./soundboard-clips";
import { useVoice } from "./voice-provider";

/** Round trip, packet loss and bitrate, read every 2 seconds while open, for troubleshooting. */
export function ConnectionPanel() {
  const { engine, snap } = useVoice();
  const [stats, setStats] = useState<ConnectionStats | null>(null);
  const [share, setShare] = useState<VideoStats | null>(null);
  const [mine, setMine] = useState<VideoStats | null>(null);
  useEffect(() => {
    if (snap.phase === "idle") return;
    const read = () => {
      void engine.stats()?.then(setStats).catch(() => undefined);
      const focus = engine.focusStats();
      if (focus) void focus.then(setShare).catch(() => undefined);
      else setShare(null);
      const out = engine.sendStats();
      if (out) void out.then(setMine).catch(() => undefined);
      else setMine(null);
    };
    read();
    const t = setInterval(read, 2000);
    return () => clearInterval(t);
  }, [engine, snap.phase]);
  const show = (v: number | null | undefined, unit: string) => (v === null || v === undefined ? "Measuring" : `${v} ${unit}`);
  const video = (v: VideoStats) => `${v.width && v.height ? `${v.width}×${v.height}` : "Measuring"}${v.fps !== null ? `, ${v.fps} fps` : ""}${v.kbps !== null ? `, ${v.kbps} kbps` : ""}`;
  return (
    <section className="bb-vc-sheet" aria-labelledby="bb-vc-conn">
      <h3 id="bb-vc-conn">
        <Gauge className="bb-ico" aria-hidden />
        Connection
      </h3>
      <dl className="bb-vc-stats">
        <div>
          <dt>Round trip</dt>
          <dd>{show(stats?.rttMs, "ms")}</dd>
        </div>
        <div>
          <dt>Packet loss</dt>
          <dd>{show(stats?.lossPct, "%")}</dd>
        </div>
        <div>
          <dt>Sending</dt>
          <dd>{show(stats?.sendKbps, "kbps")}</dd>
        </div>
        <div>
          <dt>Receiving</dt>
          <dd>{show(stats?.receiveKbps, "kbps")}</dd>
        </div>
        {share ? (
          <div className="col-span-2">
            <dt>Share you are watching</dt>
            <dd>{video(share)}</dd>
          </div>
        ) : null}
        {mine ? (
          <div className="col-span-2">
            <dt>Your share, going out</dt>
            <dd>
              {video(mine)}
              {mine.limit ? <small className="block font-body text-xs font-normal text-text-muted">{mine.limit === "bandwidth" ? "Held back by your upload speed" : "Held back by this computer's processor"}</small> : null}
            </dd>
          </div>
        ) : null}
      </dl>
    </section>
  );
}

/** Short built-in sounds anyone in the room can play; Clear Clutter turns other people's off for you. */
export function Soundboard() {
  const { engine } = useVoice();
  const prefs = useVoicePrefs();
  return (
    <section className="bb-vc-sheet" aria-labelledby="bb-vc-sb">
      <h3 id="bb-vc-sb">
        <AudioLines className="bb-ico" aria-hidden />
        Soundboard
      </h3>
      <div className="bb-vc-sounds">
        {SOUNDBOARD.map((s) => (
          <Button key={s.id} variant="secondary" size="sm" onClick={() => engine.playSoundboard(s.id)}>
            Play {s.label.toLowerCase()}
          </Button>
        ))}
      </div>
      <SoundboardClips />
      <Switch label="Clear Clutter: no soundboard sounds from others" checked={prefs.soundboardOff} onCheckedChange={(on) => setPrefs({ soundboardOff: on })} />
    </section>
  );
}

/** Saves a room setting; the server audits it. */
export function useRoomSave(summary: VoiceRoomSummary | null, onChange: (next: VoiceRoomSummary) => void) {
  const { toast } = useToast();
  return async (patch: { enabled?: boolean; mode?: "voice" | "music" }) => {
    if (!summary) return;
    try {
      onChange(await api.voice.updateRoom(summary.roomId, patch));
    } catch (e) {
      toast({ title: e instanceof Error ? e.message : "Could not save. Try again.", tone: "danger" });
    }
  };
}

/**
 * Admins and Superadmins: the room's audio mode, as entries for the meeting's More menu. Picking one saves it
 * and closes the menu; it applies to the people who join next.
 */
export function roomSettingsItems(summary: VoiceRoomSummary, save: ReturnType<typeof useRoomSave>): MenuEntry[] {
  return [
    ...(summary.kind === "channel"
      ? ([{ kind: "checkbox", id: "enabled", label: "Voice room in this channel", checked: summary.enabled, onSelect: () => void save({ enabled: !summary.enabled }) }] as MenuEntry[])
      : []),
    { kind: "group", id: "mode", label: "Audio mode" },
    { kind: "radio", id: "voice", label: "Voice", checked: summary.mode === "voice", onSelect: () => void save({ mode: "voice" }) },
    {
      kind: "radio",
      id: "music",
      label: "Music",
      description: "128 kbps stereo, no echo or noise removal. Applies to people who join next.",
      checked: summary.mode === "music",
      onSelect: () => void save({ mode: "music" }),
    },
  ];
}
