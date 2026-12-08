"use client";

import { useEffect, useState } from "react";
import { AudioLines, Gauge, Settings } from "lucide-react";
import type { VoiceRoomSummary } from "@big-brain/types";
import { Button, IconButton, Menu, Switch, useToast, type MenuEntry } from "@big-brain/ui";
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

/** Saves a room setting; the server audits it. */
function useRoomSave(summary: VoiceRoomSummary, onChange: (next: VoiceRoomSummary) => void) {
  const { toast } = useToast();
  return async (patch: { enabled?: boolean; mode?: "voice" | "music" }) => {
    try {
      onChange(await api.voice.updateRoom(summary.roomId, patch));
    } catch (e) {
      toast({ title: e instanceof Error ? e.message : "Could not save. Try again.", tone: "danger" });
    }
  };
}

/**
 * The room settings behind a gear in the room's header. `onMedia`: the trigger sits on the dark meeting stage.
 * Admins and Superadmins. "Voice room in this channel" keeps the menu open; the audio mode picks one and closes it.
 */
export function RoomSettingsMenu({ summary, onChange, className, onMedia = false }: { summary: VoiceRoomSummary; onChange: (next: VoiceRoomSummary) => void; className?: string; onMedia?: boolean }) {
  const save = useRoomSave(summary, onChange);
  const items: MenuEntry[] = [
    ...(summary.kind === "channel"
      ? ([
          { kind: "checkbox", id: "enabled", label: "Voice room in this channel", checked: summary.enabled, onSelect: () => void save({ enabled: !summary.enabled }) },
          { kind: "separator", id: "sep-mode" },
        ] as MenuEntry[])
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
  return (
    <span className={className}>
      <Menu
        align="end"
        label="Room settings"
        className="w-[min(300px,calc(100vw-32px))]"
        items={items}
        trigger={
          onMedia ? (
            <button type="button" className="bb-vc-cb bb-vc-cb--ghost bb-vc-cb--sm" aria-label="Room settings" title="Room settings">
              <Settings className="bb-ico" aria-hidden />
            </button>
          ) : (
            <IconButton label="Room settings" tooltip="Room settings" icon={Settings} />
          )
        }
      />
    </span>
  );
}
