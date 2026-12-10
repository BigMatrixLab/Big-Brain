import type { VoiceChannel } from "@big-brain/types";

/** The room a new online meeting should use: its project's voice channel, else a channel for everyone, else the first one. */
export function preferredRoom(channels: readonly VoiceChannel[], projectId: string): VoiceChannel | undefined {
  const on = channels.filter((c) => c.enabled);
  return on.find((c) => projectId && c.projectId === projectId) ?? on.find((c) => c.projectId === null && c.entityScope === null) ?? on[0];
}
