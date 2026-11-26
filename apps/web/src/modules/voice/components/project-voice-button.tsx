"use client";

import { Headphones } from "lucide-react";
import { Button } from "@big-brain/ui";
import { api } from "@/shared/api/client";
import { useResource } from "@/shared/data/use-resource";
import { roomLink } from "../lib/room-link";

/**
 * Meetings: "Use the project's voice channel" fills the meeting link with the project's first
 * voice channel. Nothing shows when voice is not set up or the project has no voice channel.
 */
export function ProjectVoiceButton({ projectId, onPick }: { projectId: string; onPick: (link: string) => void }) {
  const channels = useResource(() => api.voice.channels(), [projectId]);
  const channel = channels.status === "ready" ? channels.data.find((c) => c.projectId === projectId && c.enabled) : undefined;
  if (!channel) return null;
  return (
    <Button size="sm" variant="ghost" icon={Headphones} onClick={() => onPick(roomLink(channel.id))}>
      {`Use the voice channel "${channel.name}"`}
    </Button>
  );
}
