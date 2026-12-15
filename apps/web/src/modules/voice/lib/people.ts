import type { VoiceDevice, VoicePerson, VoiceRoomState, VoiceShareMode } from "@big-brain/types";

/** One person in the room with their devices folded together, as cards and lists show them. */
export interface RoomPerson {
  person: VoicePerson;
  devices: VoiceDevice[];
  isMe: boolean;
  speaking: boolean;
  /** Muted on every device that has the sound. */
  muted: boolean;
  deafened: boolean;
  /** The device whose camera is on, if any. */
  cameraDevice: string | null;
  /** The first device that is sharing its screen, if any. */
  liveDevice: string | null;
  /** Every device of theirs that is sharing: one person may share from two devices. */
  liveDevices: string[];
  /** Their hand is up. */
  handUp: boolean;
  /** On a stage: they may talk. Always true without a stage. */
  speaker: boolean;
  /** A card for one of their devices (they joined from more than one, see deviceCards); null for the whole person. */
  device: VoiceDevice | null;
}

export function roomPeople(room: VoiceRoomState | null, myUserId: string): RoomPerson[] {
  if (!room) return [];
  return room.people
    .map((person) => {
      const devices = room.devices.filter((d) => d.userId === person.id);
      const live = devices.filter((d) => !d.soundElsewhere);
      return {
        person,
        devices,
        isMe: person.id === myUserId,
        speaking: devices.some((d) => d.speaking),
        muted: live.length > 0 && live.every((d) => d.muted),
        deafened: live.length > 0 && live.every((d) => d.deafened),
        cameraDevice: devices.find((d) => d.camera)?.deviceId ?? null,
        liveDevice: devices.find((d) => d.sharing)?.deviceId ?? null,
        liveDevices: devices.filter((d) => d.sharing).map((d) => d.deviceId),
        handUp: (room.hands ?? []).some((h) => h.userId === person.id),
        speaker: !room.stage || (room.speakerIds ?? []).includes(person.id),
        device: null,
      };
    })
    .filter((p) => p.devices.length > 0);
}

/** One line under a person's name: "Sharing screen", "Speaking", "Muted", "Deafened" or "In the room". */
export function personLine(p: RoomPerson): string {
  if (p.handUp) return "Hand raised";
  if (p.liveDevice) return "Sharing screen";
  if (p.speaking) return "Speaking";
  if (p.deafened) return "Deafened";
  if (p.muted) return "Muted";
  return p.devices.length > 1 ? `${p.devices.length} devices` : "In the room";
}

/** The person to show large: whoever speaks, else the first camera, else the first person. */
export function mainSpeaker(people: RoomPerson[], spotlightId?: string | null): RoomPerson | null {
  // A spotlight (guest meetings) beats everything: the host chose who everyone sees large.
  const spotlit = spotlightId ? people.find((p) => p.person.id === spotlightId) : undefined;
  if (spotlit) return spotlit;
  return people.find((p) => p.speaking && !p.isMe && p.cameraDevice) ?? people.find((p) => p.speaking && !p.isMe) ?? people.find((p) => p.cameraDevice && !p.isMe) ?? people.find((p) => !p.isMe) ?? people[0] ?? null;
}

/** One screen share in the room: whose, from which device, and how it is tuned. */
export interface RoomStream {
  deviceId: string;
  person: RoomPerson;
  /** Shared from this very device: it plays the local capture, nothing is pulled. */
  local: boolean;
  mode: VoiceShareMode;
}

/** Every share in the room, several people (or devices) at once, in the order people are listed. */
export function roomStreams(people: RoomPerson[], myDeviceId: string): RoomStream[] {
  return people.flatMap((p) =>
    p.devices.filter((d) => d.sharing).map((d) => ({ deviceId: d.deviceId, person: p, local: d.deviceId === myDeviceId, mode: d.sharing?.mode ?? "detail" })),
  );
}


/**
 * Cards for the meeting, as Google Meet shows them: one per device. Someone in on a laptop and a phone gets two
 * cards, each with that device's own microphone, camera and share. A device whose sound is on the other one
 * shows as muted.
 */
export function deviceCards(people: RoomPerson[]): RoomPerson[] {
  return people.flatMap((p) =>
    p.devices.length < 2
      ? [p]
      : p.devices.map((d) => ({
          ...p,
          devices: [d],
          device: d,
          speaking: d.speaking,
          muted: d.muted || d.soundElsewhere,
          deafened: d.deafened && !d.soundElsewhere,
          cameraDevice: d.camera ? d.deviceId : null,
          liveDevice: d.sharing ? d.deviceId : null,
          liveDevices: d.sharing ? [d.deviceId] : [],
        })),
  );
}

/** A card's key: the device when the person has several cards, else the person. */
export const cardKey = (p: RoomPerson): string => p.device?.deviceId ?? p.person.id;