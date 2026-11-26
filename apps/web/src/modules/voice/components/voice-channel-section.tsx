"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Plus, Volume2 } from "lucide-react";
import type { VoiceChannel } from "@big-brain/types";
import { IconButton, cx } from "@big-brain/ui";
import { api } from "@/shared/api/client";
import { useResource } from "@/shared/data/use-resource";
import { routes } from "@/shared/nav/routes";
import { NewVoiceChannelDialog } from "./new-voice-channel-dialog";
import { RoomPresence } from "./room-presence";
import { useVoice } from "./voice-provider";

const POLL_MS = 15_000;

export interface VoiceChannelSectionProps {
  /** The voice channel open in Chat's main area. */
  activeId: string | null;
  /** Admins and Superadmins add voice channels. */
  canCreate: boolean;
  /** Narrows the list as the conversation search does. */
  query: string;
}

/**
 * Chat's Voice channels section (Discord style, approved voice.html section 3): every voice
 * channel the viewer can join, with the people inside listed under it without joining.
 * Polls every 15 seconds while the tab is visible; the room the viewer is in shows live state.
 */
export function VoiceChannelSection({ activeId, canCreate, query }: VoiceChannelSectionProps) {
  const { status, snap } = useVoice();
  const channels = useResource(() => api.voice.channels(), []);
  const [adding, setAdding] = useState(false);

  useEffect(() => {
    const t = setInterval(() => {
      if (document.visibilityState === "visible") channels.reload();
    }, POLL_MS);
    return () => clearInterval(t);
  }, [channels.reload]);

  if (!status?.configured || channels.status !== "ready") return null;
  const q = query.trim().toLowerCase();
  const shown = channels.data.filter((c) => !q || c.name.toLowerCase().includes(q) || (c.projectName ?? "").toLowerCase().includes(q));
  if (shown.length === 0 && !canCreate) return null;

  return (
    <section aria-labelledby="chat-section-voice">
      <div className="flex items-center justify-between">
        <h3 id="chat-section-voice" className="bb-sidebar__group bb-label m-0">
          Voice channels
        </h3>
        {canCreate ? <IconButton label="Add a voice channel" tooltip="Add a voice channel" icon={Plus} size="sm" onClick={() => setAdding(true)} /> : null}
      </div>
      <ul className="bb-vc-group">
        {shown.map((c) => (
          <li key={c.id}>
            <VoiceChannelRow
              channel={c}
              active={c.id === activeId}
              inside={snap.roomId === c.id && snap.phase !== "idle"}
              liveCount={snap.roomId === c.id && snap.room ? new Set(snap.room.devices.map((d) => d.userId)).size : null}
            />
            <RoomPresence conversationId={c.id} summary={c.summary} />
          </li>
        ))}
      </ul>
      {canCreate ? (
        <NewVoiceChannelDialog
          open={adding}
          onClose={() => setAdding(false)}
          onCreated={() => {
            setAdding(false);
            channels.reload();
          }}
        />
      ) : null}
    </section>
  );
}

function VoiceChannelRow({ channel, active, inside, liveCount }: { channel: VoiceChannel; active: boolean; inside: boolean; liveCount: number | null }) {
  // The room you are in counts from the live connection, so you show at once, not on the next poll.
  const count = liveCount ?? channel.summary.people.length;
  const off = !channel.enabled;
  return (
    <Link
      href={routes.voice(channel.id)}
      scroll={false}
      className={cx("bb-vc-ch", active && "is-open", count > 0 && "is-live")}
      aria-current={active ? "page" : undefined}
      aria-label={`Voice channel ${channel.name}${channel.projectName && channel.projectName !== channel.name ? `, ${channel.projectName}` : ""}, ${off ? "switched off" : count === 0 ? "empty" : `${count} in the room`}${inside ? ", you are in it" : ""}`}
    >
      <Volume2 className="bb-ico" aria-hidden />
      <span className="bb-vc-ch__name">{channel.name}</span>
      <span className="bb-vc-word">{off ? "Off" : count === 0 ? "Empty" : count}</span>
    </Link>
  );
}
