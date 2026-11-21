"use client";

import { useEffect, useState } from "react";
import { AudioLines, Gauge, Music } from "lucide-react";
import type { VoiceRoomSummary } from "@big-brain/types";
import { Button, SegmentedControl, Switch, useToast } from "@big-brain/ui";
import { api } from "@/shared/api/client";
import type { ConnectionStats } from "../lib/transport";
import { SOUNDBOARD } from "../lib/sounds";
import { setPrefs, useVoicePrefs } from "../lib/prefs";
import { useVoice } from "./voice-provider";

/** Round trip, packet loss and bitrate, read every 2 seconds while open, for troubleshooting. */
export function ConnectionPanel() {
  const { engine, snap } = useVoice();
  const [stats, setStats] = useState<ConnectionStats | null>(null);
  useEffect(() => {
    if (snap.phase === "idle") return;
    const read = () => void engine.stats()?.then(setStats).catch(() => undefined);
    read();
    const t = setInterval(read, 2000);
    return () => clearInterval(t);
  }, [engine, snap.phase]);
  const show = (v: number | null | undefined, unit: string) => (v === null || v === undefined ? "Measuring" : `${v} ${unit}`);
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
      <Switch label="Clear Clutter: no soundboard sounds from others" checked={prefs.soundboardOff} onCheckedChange={(on) => setPrefs({ soundboardOff: on })} />
    </section>
  );
}

/** Admins and Superadmins: switch the room on or off, and voice or music mode. Audited by the server. */
export function RoomSettings({ summary, onChange }: { summary: VoiceRoomSummary; onChange: (next: VoiceRoomSummary) => void }) {
  const { toast } = useToast();
  const save = async (patch: { enabled?: boolean; mode?: "voice" | "music" }) => {
    try {
      onChange(await api.voice.updateRoom(summary.roomId, patch));
    } catch (e) {
      toast({ title: e instanceof Error ? e.message : "Could not save. Try again.", tone: "danger" });
    }
  };
  return (
    <section className="bb-vc-sheet" aria-labelledby="bb-vc-rs">
      <h3 id="bb-vc-rs">
        <Music className="bb-ico" aria-hidden />
        Room settings
      </h3>
      {summary.kind === "channel" ? <Switch label="Voice room in this channel" checked={summary.enabled} onCheckedChange={(on) => void save({ enabled: on })} /> : null}
      <SegmentedControl
        label="Audio mode"
        size="sm"
        value={summary.mode}
        onValueChange={(mode) => void save({ mode })}
        options={[
          { value: "voice", label: "Voice" },
          { value: "music", label: "Music" },
        ]}
      />
      <p className="bb-vc-note m-0">Music sends 128 kbps stereo with echo cancellation and noise removal off. People who join next get it.</p>
    </section>
  );
}
