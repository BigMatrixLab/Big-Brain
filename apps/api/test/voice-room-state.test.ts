import { describe, expect, it } from "vitest";
import {
  AWAY_GRACE_MS,
  RECONNECT_GRACE_MS,
  RING_MS,
  callLine,
  emptyRoom,
  expireRing,
  findDevice,
  join,
  leave,
  leaveEverywhere,
  markConnected,
  markDisconnected,
  muteForRoom,
  patchDevice,
  reset,
  resolveTracks,
  setAway,
  setSpeaking,
  setTracks,
  settleRing,
  startRing,
  sweep,
  takeSound,
  type JoinInput,
} from "../src/durable/voice-room-state";

// VoiceRoom live state, without sockets (plan, section 13).

const T0 = 1_800_000_000_000;
const tanvir = { id: "usr_tanvir", name: "Tanvir Hasan" };
const farhan = { id: "usr_farhan", name: "Farhan Mahmud" };

function input(person: { id: string; name: string }, deviceId: string, extra: Partial<JoinInput> = {}): JoinInput {
  return { person, deviceId, kind: "laptop", sessionId: `ses-${deviceId}`, muted: false, status: "online", ...extra };
}

describe("VoiceRoom state: join and leave", () => {
  it("adds devices, people and the start time, and forgets everything when the last one leaves", () => {
    const room = emptyRoom();
    join(room, input(tanvir, "dev-laptop"), T0);
    join(room, input(farhan, "dev-farhan"), T0 + 1000);
    expect(room.devices.map((d) => d.deviceId)).toEqual(["dev-laptop", "dev-farhan"]);
    expect(Object.keys(room.people)).toEqual(["usr_tanvir", "usr_farhan"]);
    expect(room.startedAt).toBe(T0);
    expect(room.peak).toBe(2);
    expect(leave(room, "dev-farhan")).toEqual(["dev-farhan"]);
    expect(room.people.usr_farhan).toBeUndefined();
    leave(room, "dev-laptop");
    expect(room.devices).toHaveLength(0);
    expect(reset(room, T0 + 12 * 60_000)).toEqual({ lengthMs: 12 * 60_000, peak: 2 });
    expect(room.startedAt).toBeNull();
  });

  it("joining again from the same device replaces it (a reload)", () => {
    const room = emptyRoom();
    join(room, input(tanvir, "dev-laptop"), T0);
    join(room, input(tanvir, "dev-laptop", { sessionId: "ses-new" }), T0 + 5000);
    expect(room.devices).toHaveLength(1);
    expect(room.devices[0]?.sessionId).toBe("ses-new");
  });

  it("joins muted when asked (the Join muted setting)", () => {
    const room = emptyRoom();
    join(room, input(tanvir, "dev-laptop", { muted: true }), T0);
    expect(room.devices[0]?.muted).toBe(true);
  });
});

describe("VoiceRoom state: the two-device rule", () => {
  it("keeps the phone in the room with its microphone and sound off when the laptop joins", () => {
    const room = emptyRoom();
    join(room, input(tanvir, "dev-phone", { kind: "phone" }), T0);
    const { handedOff } = join(room, input(tanvir, "dev-laptop"), T0 + 1000);
    expect(handedOff).toEqual(["dev-phone"]);
    expect(findDevice(room, "dev-phone")?.soundElsewhere).toBe(true);
    expect(findDevice(room, "dev-laptop")?.soundElsewhere).toBe(false);
    // One person, two devices.
    expect(Object.keys(room.people)).toEqual(["usr_tanvir"]);
    expect(room.peak).toBe(1);
  });

  it("a device reconnecting keeps where the sound is: the laptop rejoining does not take it from the phone", () => {
    const room = emptyRoom();
    join(room, input(tanvir, "dev-laptop"), T0);
    join(room, input(tanvir, "dev-phone", { kind: "phone" }), T0 + 1000);
    expect(findDevice(room, "dev-laptop")?.soundElsewhere).toBe(true);
    // The laptop's network blips and it joins again with the same device id.
    expect(join(room, input(tanvir, "dev-laptop"), T0 + 2000).handedOff).toEqual([]);
    expect(findDevice(room, "dev-laptop")?.soundElsewhere).toBe(true);
    expect(findDevice(room, "dev-phone")?.soundElsewhere).toBe(false);
    // And the phone, which has the sound, keeps it when it reconnects.
    join(room, input(tanvir, "dev-phone", { kind: "phone" }), T0 + 3000);
    expect(findDevice(room, "dev-phone")?.soundElsewhere).toBe(false);
  });

  it("does not hand off other people's devices", () => {
    const room = emptyRoom();
    join(room, input(farhan, "dev-farhan"), T0);
    expect(join(room, input(tanvir, "dev-laptop"), T0).handedOff).toEqual([]);
    expect(findDevice(room, "dev-farhan")?.soundElsewhere).toBe(false);
  });

  it("Unmute here moves the sound back and mutes the newest device the same way", () => {
    const room = emptyRoom();
    join(room, input(tanvir, "dev-phone", { kind: "phone" }), T0);
    join(room, input(tanvir, "dev-laptop"), T0 + 1000);
    expect(takeSound(room, "dev-phone")).toBe(true);
    expect(findDevice(room, "dev-phone")?.soundElsewhere).toBe(false);
    expect(findDevice(room, "dev-laptop")?.soundElsewhere).toBe(true);
    expect(takeSound(room, "dev-phone")).toBe(false);
  });

  it("gives the sound back to the remaining device when the one with sound leaves", () => {
    const room = emptyRoom();
    join(room, input(tanvir, "dev-phone", { kind: "phone" }), T0);
    join(room, input(tanvir, "dev-laptop"), T0 + 1000);
    leave(room, "dev-laptop");
    expect(findDevice(room, "dev-phone")?.soundElsewhere).toBe(false);
  });

  it("Leave on all devices removes every device of the person", () => {
    const room = emptyRoom();
    join(room, input(tanvir, "dev-phone", { kind: "phone" }), T0);
    join(room, input(tanvir, "dev-laptop"), T0);
    join(room, input(farhan, "dev-farhan"), T0);
    expect(leaveEverywhere(room, "usr_tanvir").sort()).toEqual(["dev-laptop", "dev-phone"]);
    expect(room.devices.map((d) => d.deviceId)).toEqual(["dev-farhan"]);
  });

  it("a muted-elsewhere device cannot speak", () => {
    const room = emptyRoom();
    join(room, input(tanvir, "dev-phone", { kind: "phone" }), T0);
    join(room, input(tanvir, "dev-laptop"), T0);
    expect(setSpeaking(room, "dev-phone", true, T0 + 1000)).toBe(false);
  });
});

describe("VoiceRoom state: speaking and own controls", () => {
  it("throttles speaking changes to four a second and ignores repeats", () => {
    const room = emptyRoom();
    join(room, input(tanvir, "dev-laptop"), T0);
    expect(setSpeaking(room, "dev-laptop", true, T0 + 1000)).toBe(true);
    expect(setSpeaking(room, "dev-laptop", true, T0 + 1010)).toBe(false);
    expect(setSpeaking(room, "dev-laptop", false, T0 + 1100)).toBe(false);
    expect(setSpeaking(room, "dev-laptop", false, T0 + 1250)).toBe(true);
  });

  it("never shows a muted device speaking, and muting stops speaking", () => {
    const room = emptyRoom();
    join(room, input(tanvir, "dev-laptop"), T0);
    setSpeaking(room, "dev-laptop", true, T0 + 1000);
    expect(patchDevice(room, "dev-laptop", { muted: true })).toBe(true);
    expect(findDevice(room, "dev-laptop")?.speaking).toBe(false);
    expect(setSpeaking(room, "dev-laptop", true, T0 + 2000)).toBe(false);
  });

  it("deafening also mutes, and an unchanged patch reports no change", () => {
    const room = emptyRoom();
    join(room, input(tanvir, "dev-laptop"), T0);
    expect(patchDevice(room, "dev-laptop", { deafened: true })).toBe(true);
    expect(findDevice(room, "dev-laptop")).toMatchObject({ deafened: true, muted: true });
    expect(patchDevice(room, "dev-laptop", { deafened: true })).toBe(false);
    expect(patchDevice(room, "dev-laptop", { camera: true, sharing: { mode: "detail", audio: false } })).toBe(true);
  });
});

describe("VoiceRoom state: tracks", () => {
  it("lets devices pull only tracks published in this room", () => {
    const room = emptyRoom();
    join(room, input(farhan, "dev-farhan"), T0);
    setTracks(room, "dev-farhan", [{ name: "mic", kind: "mic" }, { name: "screen", kind: "screen" }], []);
    expect(resolveTracks(room, [{ deviceId: "dev-farhan", name: "screen" }, { deviceId: "dev-farhan", name: "camera" }, { deviceId: "dev-elsewhere", name: "mic" }])).toEqual([
      { deviceId: "dev-farhan", name: "screen", sessionId: "ses-dev-farhan" },
      { deviceId: "dev-farhan", name: "camera", sessionId: null },
      { deviceId: "dev-elsewhere", name: "mic", sessionId: null },
    ]);
    setTracks(room, "dev-farhan", [], ["screen"]);
    expect(findDevice(room, "dev-farhan")?.tracks).toEqual([{ name: "mic", kind: "mic" }]);
  });

  it("ends a share when its screen track closes, even if the device never said so", () => {
    const room = emptyRoom();
    join(room, input(farhan, "dev-farhan"), T0);
    patchDevice(room, "dev-farhan", { sharing: { mode: "detail", audio: false } });
    setTracks(room, "dev-farhan", [{ name: "screen", kind: "screen" }], []);
    setTracks(room, "dev-farhan", [], ["camera"]);
    expect(findDevice(room, "dev-farhan")?.sharing).not.toBeNull();
    setTracks(room, "dev-farhan", [], ["screen", "screen_audio"]);
    expect(findDevice(room, "dev-farhan")?.sharing).toBeNull();
  });
});

describe("VoiceRoom state: timeouts", () => {
  it("removes a device whose socket stayed closed for more than 30 seconds, and keeps one that reconnects", () => {
    const room = emptyRoom();
    join(room, input(tanvir, "dev-laptop"), T0);
    join(room, input(farhan, "dev-farhan"), T0);
    markConnected(room, "dev-laptop");
    markConnected(room, "dev-farhan");
    markDisconnected(room, "dev-laptop", T0 + 1000);
    markDisconnected(room, "dev-farhan", T0 + 1000);
    markConnected(room, "dev-farhan");
    expect(sweep(room, T0 + 1000 + RECONNECT_GRACE_MS + 1, new Map([["dev-farhan", T0 + 30_000]]))).toEqual(["dev-laptop"]);
    expect(room.devices.map((d) => d.deviceId)).toEqual(["dev-farhan"]);
  });

  it("removes a device that never opened its socket, and one whose pings stopped", () => {
    const room = emptyRoom();
    join(room, input(tanvir, "dev-never"), T0);
    join(room, input(farhan, "dev-silent"), T0);
    markConnected(room, "dev-silent");
    expect(sweep(room, T0 + 10_000, new Map([["dev-silent", T0]]))).toEqual([]);
    expect(sweep(room, T0 + 31_000, new Map([["dev-silent", T0]])).sort()).toEqual(["dev-never", "dev-silent"]);
  });
});

describe("VoiceRoom state: a page in the background", () => {
  it("keeps a device that said it went to the background, past the normal grace, then removes it", () => {
    const room = emptyRoom();
    join(room, input(tanvir, "dev-phone"), T0);
    join(room, input(farhan, "dev-laptop"), T0);
    markConnected(room, "dev-phone");
    markConnected(room, "dev-laptop");
    expect(setAway(room, "dev-phone", true, T0 + 1000)).toBe(true);
    expect(setAway(room, "dev-phone", true, T0 + 2000)).toBe(false);
    // No heartbeat from either for two minutes: the laptop goes, the phone stays.
    expect(sweep(room, T0 + 120_000, new Map([["dev-phone", T0], ["dev-laptop", T0]]))).toEqual(["dev-laptop"]);
    expect(sweep(room, T0 + AWAY_GRACE_MS + 1, new Map([["dev-phone", T0]]))).toEqual(["dev-phone"]);
  });

  it("keeps an away device whose socket closed, and uses the normal grace again once it is back", () => {
    const room = emptyRoom();
    join(room, input(tanvir, "dev-phone"), T0);
    markConnected(room, "dev-phone");
    setAway(room, "dev-phone", true, T0 + 1000);
    markDisconnected(room, "dev-phone", T0 + 2000);
    expect(sweep(room, T0 + 2000 + RECONNECT_GRACE_MS + 1, new Map())).toEqual([]);
    markConnected(room, "dev-phone");
    expect(setAway(room, "dev-phone", false, T0 + 60_000)).toBe(true);
    markDisconnected(room, "dev-phone", T0 + 61_000);
    expect(sweep(room, T0 + 61_000 + RECONNECT_GRACE_MS + 1, new Map())).toEqual(["dev-phone"]);
  });
});

describe("VoiceRoom state: moderation", () => {
  it("Mute for the room mutes every device of the person; they can unmute themselves", () => {
    const room = emptyRoom();
    join(room, input(farhan, "dev-a"), T0);
    join(room, input(farhan, "dev-b"), T0);
    setSpeaking(room, "dev-b", true, T0 + 1000);
    expect(muteForRoom(room, "usr_farhan")).toBe(2);
    expect(room.devices.every((d) => d.muted && !d.speaking)).toBe(true);
    expect(patchDevice(room, "dev-b", { muted: false })).toBe(true);
    expect(muteForRoom(room, "usr_nobody")).toBe(0);
  });
});

describe("VoiceRoom state: DM ringing", () => {
  it("rings the others, stops when all answered or declined, and expires after 30 seconds", () => {
    const room = emptyRoom();
    startRing(room, "usr_tanvir", ["usr_tanvir", "usr_farhan", "usr_nadia"], false, T0);
    expect(room.ring?.pendingIds).toEqual(["usr_farhan", "usr_nadia"]);
    expect(settleRing(room, "usr_farhan", "declined")).toBe(true);
    expect(room.ring?.declinedIds).toEqual(["usr_farhan"]);
    expect(settleRing(room, "usr_farhan", "answered")).toBe(false);
    expect(expireRing(room, T0 + RING_MS - 1)).toEqual([]);
    expect(expireRing(room, T0 + RING_MS)).toEqual(["usr_nadia"]);
    expect(room.ring).toBeNull();
    startRing(room, "usr_tanvir", ["usr_farhan"], true, T0);
    settleRing(room, "usr_farhan", "answered");
    expect(room.ring).toBeNull();
  });

  it("writes the quiet DM line for the call's length", () => {
    expect(callLine(12 * 60_000)).toBe("Call, 12 minutes");
    expect(callLine(20_000)).toBe("Call, 1 minute");
    expect(callLine(125 * 60_000)).toBe("Call, 2 hours 5 minutes");
  });
});

describe("huddle lines", () => {
  it("says who started it and how long it lasted", async () => {
    const { huddleEndLine, huddleStartLine } = await import("../src/durable/voice-room-state");
    expect(huddleStartLine("Nadia Rahman")).toBe("Nadia Rahman started a meeting");
    expect(huddleEndLine(12 * 60_000)).toBe("Meeting ended, 12 minutes");
    expect(huddleEndLine(125 * 60_000)).toBe("Meeting ended, 2 hours 5 minutes");
  });
});
