import type { VoiceDevice, VoiceRoomState, VoiceTrackKind } from "@big-brain/types";
import { trackKey, type Rid, type TrackKey } from "./transport";

/*
 * Which remote tracks this device should receive, and at which layer. Pure, so
 * the egress rules are tested (plan.test.ts):
 *  - microphones of everyone else, but none while this device's sound is on the
 *    person's other device (two-device rule), and none from people muted for me;
 *  - cameras at half size, the focused one in full;
 *  - every live stream as its 3 fps preview, and the ones being watched (up to two side by side) in full; the
 *    one in focus with its sound. The viewer's own other devices' streams too, without sound.
 */

/** How many streams are watched at once, side by side on the stage. */
export const WATCH_FULL = 2;

export interface PlanInput {
  myDeviceId: string;
  myUserId: string;
  soundElsewhere: boolean;
  mutedForMe: ReadonlySet<string>;
  /** Device ids of streams being watched; the first is in focus. */
  watching: readonly string[];
  /** A camera shown large (meeting layout speaker), or null. */
  focusCamera: string | null;
}

export interface PlannedTrack {
  deviceId: string;
  name: VoiceTrackKind;
  rid?: Rid;
  /** When the device joined. It changes when the device joins again (a reload, a fresh connection): pull afresh. */
  since?: string;
}

const has = (d: VoiceDevice, name: VoiceTrackKind) => d.tracks.some((t) => t.name === name);

export function planTracks(room: VoiceRoomState, input: PlanInput): Map<TrackKey, PlannedTrack> {
  const out = new Map<TrackKey, PlannedTrack>();
  const add = (t: PlannedTrack) => out.set(trackKey(t.deviceId, t.name), t);
  const focus = input.watching[0] ?? null;
  for (const d of room.devices) {
    if (d.deviceId === input.myDeviceId) continue;
    // The viewer's other devices: their screen can be watched here (a share from the laptop, on the phone), but
    // never their sound or camera.
    const mine = d.userId === input.myUserId;
    const since = d.joinedAt;
    if (!mine && has(d, "mic") && !input.soundElsewhere && !d.soundElsewhere && !input.mutedForMe.has(d.userId)) add({ deviceId: d.deviceId, name: "mic", since });
    if (!mine && d.camera && has(d, "camera")) add({ deviceId: d.deviceId, name: "camera", rid: input.focusCamera === d.deviceId ? "f" : "h", since });
    if (d.sharing && has(d, "screen")) {
      // A share is one full-quality layer (see screenLayers): no layer to pick, the grid card and the stage get the same picture.
      add({ deviceId: d.deviceId, name: "screen", since });
      if (!mine && focus === d.deviceId && has(d, "screen_audio") && !input.soundElsewhere) add({ deviceId: d.deviceId, name: "screen_audio", since });
    }
  }
  return out;
}

/** What changes between two plans: tracks to pull, to drop, and to switch layer. */
export function diffPlans(before: Map<TrackKey, PlannedTrack>, after: Map<TrackKey, PlannedTrack>) {
  const pull: PlannedTrack[] = [];
  const drop: TrackKey[] = [];
  const layer: { key: TrackKey; rid: Rid }[] = [];
  for (const [key, t] of after) {
    const old = before.get(key);
    if (!old) pull.push(t);
    else if (old.since !== t.since) {
      // The device joined again: its old track is gone with its old session, so drop it and pull the new one.
      drop.push(key);
      pull.push(t);
    } else if (t.rid && old.rid !== t.rid) layer.push({ key, rid: t.rid });
  }
  for (const key of before.keys()) if (!after.has(key)) drop.push(key);
  return { pull, drop, layer };
}

/** The viewer's own device in the room. */
export function myDevice(room: VoiceRoomState | null, deviceId: string): VoiceDevice | undefined {
  return room?.devices.find((d) => d.deviceId === deviceId);
}

/** The viewer's other devices in the room (for the pre-join notice). */
export function otherDevicesOf(room: VoiceRoomState | null, userId: string, deviceId: string): VoiceDevice[] {
  return room?.devices.filter((d) => d.userId === userId && d.deviceId !== deviceId) ?? [];
}

/** Who is live in the room, newest first. */
export function liveStreams(room: VoiceRoomState | null): VoiceDevice[] {
  return (room?.devices.filter((d) => d.sharing !== null) ?? []).sort((a, b) => b.joinedAt.localeCompare(a.joinedAt));
}
