import { describe, expect, it } from "vitest";
import type { VoiceDevice, VoiceRoomState } from "@big-brain/types";
import { voiceShortcut } from "../components/use-voice-shortcuts";
import { elapsed, initials } from "./format";
import { deviceKind } from "./device";
import { canShareAudio, levelFromRms, screenLayers, shareBitrate, shareConstraints, tuneOpus } from "./media";
import { mainSpeaker, personLine, roomPeople, roomStreams } from "./people";
import { fitGrid } from "./grid-fit";
import { diffPlans, otherDevicesOf, planTracks, type PlanInput } from "./plan";
import { DEFAULT_PREFS, parsePrefs, volumeFor } from "./prefs";
import { projectRoomId, roomIdFromLink, roomLink } from "./room-link";

function device(userId: string, deviceId: string, extra: Partial<VoiceDevice> = {}): VoiceDevice {
  return {
    deviceId,
    userId,
    kind: "laptop",
    label: "Laptop",
    muted: false,
    deafened: false,
    soundElsewhere: false,
    camera: false,
    sharing: null,
    speaking: false,
    status: "online",
    connected: true,
    tracks: [{ name: "mic", kind: "mic" }],
    joinedAt: "2026-11-21T10:00:00Z",
    ...extra,
  };
}

function room(devices: VoiceDevice[]): VoiceRoomState {
  const ids = [...new Set(devices.map((d) => d.userId))];
  return { roomId: "ch_x", kind: "channel", name: "x", mode: "voice", conversationId: "ch_x", projectId: null, startedAt: null, people: ids.map((id) => ({ id, name: id })), devices, ring: null, stage: false, speakerIds: [], hands: [] };
}

const base: PlanInput = { myDeviceId: "me-laptop", myUserId: "me", soundElsewhere: false, mutedForMe: new Set(), watching: [], focusCamera: null };

describe("planTracks: what this device pulls", () => {
  const r = room([
    device("me", "me-laptop"),
    device("me", "me-phone", { kind: "phone", soundElsewhere: true }),
    device("ann", "ann-1", { camera: true, tracks: [{ name: "mic", kind: "mic" }, { name: "camera", kind: "camera" }] }),
    device("bob", "bob-1", { sharing: { mode: "detail", audio: true }, tracks: [{ name: "mic", kind: "mic" }, { name: "screen", kind: "screen" }, { name: "screen_audio", kind: "screen_audio" }] }),
    device("cat", "cat-1", { sharing: { mode: "motion", audio: false }, tracks: [{ name: "screen", kind: "screen" }] }),
  ]);

  it("pulls other people's microphones, cameras at half size and every stream in full (one layer, no rid), never my own devices", () => {
    const plan = planTracks(r, base);
    expect([...plan.keys()].sort()).toEqual(["ann-1:camera", "ann-1:mic", "bob-1:mic", "bob-1:screen", "cat-1:screen"]);
    expect(plan.get("ann-1:camera")?.rid).toBe("h");
    expect(plan.get("bob-1:screen")?.rid).toBeUndefined();
  });

  it("pulls the streams being watched in full (two side by side), and only the one in focus with its sound", () => {
    // Watching never switches a layer: there is only the full one.
    const plan = planTracks(r, { ...base, watching: ["bob-1", "cat-1"] });
    expect(plan.get("bob-1:screen")?.rid).toBeUndefined();
    expect(plan.get("cat-1:screen")?.rid).toBeUndefined();
    expect(plan.has("bob-1:screen_audio")).toBe(true);
    expect(plan.has("cat-1:screen_audio")).toBe(false);
  });

  it("pulls a stream from my own other device, without its sound", () => {
    const mine = room([
      device("me", "me-laptop"),
      device("me", "me-desk", { sharing: { mode: "detail", audio: true }, tracks: [{ name: "mic", kind: "mic" }, { name: "screen", kind: "screen" }, { name: "screen_audio", kind: "screen_audio" }] }),
    ]);
    const plan = planTracks(mine, { ...base, watching: ["me-desk"] });
    expect([...plan.keys()]).toEqual(["me-desk:screen"]);
    expect(plan.get("me-desk:screen")?.rid).toBeUndefined();
  });

  it("pulls no audio while the sound is on my other device (two-device rule) and none from people muted for me", () => {
    const elsewhere = planTracks(r, { ...base, soundElsewhere: true, watching: ["bob-1"] });
    expect([...elsewhere.keys()].some((k) => k.endsWith(":mic") || k.endsWith(":screen_audio"))).toBe(false);
    expect(elsewhere.has("bob-1:screen")).toBe(true);
    const muted = planTracks(r, { ...base, mutedForMe: new Set(["ann"]) });
    expect(muted.has("ann-1:mic")).toBe(false);
    expect(muted.has("ann-1:camera")).toBe(true);
  });

  it("shows the focused camera in full", () => {
    expect(planTracks(r, { ...base, focusCamera: "ann-1" }).get("ann-1:camera")?.rid).toBe("f");
  });

  it("diffs plans into pulls, drops and layer switches", () => {
    const before = planTracks(r, base);
    const after = planTracks(r, { ...base, watching: ["bob-1"], mutedForMe: new Set(["ann"]), focusCamera: "ann-1" });
    const d = diffPlans(before, after);
    expect(d.pull.map((t) => `${t.deviceId}:${t.name}`)).toEqual(["bob-1:screen_audio"]);
    expect(d.drop).toEqual(["ann-1:mic"]);
    // Only a camera switches layer; watching a share does not (it has one layer).
    expect(d.layer).toEqual([{ key: "ann-1:camera", rid: "f" }]);
  });

  it("finds my other devices for the pre-join notice", () => {
    expect(otherDevicesOf(r, "me", "me-laptop").map((d) => d.deviceId)).toEqual(["me-phone"]);
    expect(otherDevicesOf(r, "me", "me-new").map((d) => d.deviceId)).toEqual(["me-laptop", "me-phone"]);
  });
});

describe("room people", () => {
  it("folds devices per person, ignoring a muted-elsewhere device for the muted word", () => {
    const people = roomPeople(room([device("me", "a", { muted: false }), device("me", "b", { soundElsewhere: true, muted: true }), device("ann", "c", { muted: true, speaking: false })]), "me");
    expect(people.map((p) => [p.person.id, p.isMe, p.muted, p.devices.length])).toEqual([
      ["me", true, false, 2],
      ["ann", false, true, 1],
    ]);
    expect(personLine(people[1] as (typeof people)[number])).toBe("Muted");
    expect(personLine(people[0] as (typeof people)[number])).toBe("2 devices");
  });

  it("puts the person speaking with a camera in the large frame", () => {
    const people = roomPeople(room([device("me", "a", { speaking: true }), device("ann", "b", { camera: true }), device("bob", "c", { speaking: true, camera: true })]), "me");
    expect(mainSpeaker(people)?.person.id).toBe("bob");
  });

  it("shows the spotlit person large, even over a speaker, and ignores a spotlight on someone who left", () => {
    const people = roomPeople(room([device("me", "a"), device("ann", "b"), device("bob", "c", { speaking: true, camera: true })]), "me");
    expect(mainSpeaker(people, "ann")?.person.id).toBe("ann");
    expect(mainSpeaker(people, "me")?.person.id).toBe("me");
    expect(mainSpeaker(people, "gone")?.person.id).toBe("bob");
    expect(mainSpeaker(people, null)?.person.id).toBe("bob");
  });
});

describe("media helpers", () => {
  const sdp = "v=0\r\nm=audio 9 UDP/TLS/RTP/SAVPF 111\r\na=rtpmap:111 opus/48000/2\r\na=fmtp:111 minptime=10;useinbandfec=1\r\n";

  it("turns on FEC and DTX for voice and stereo 128 kbps for music", () => {
    expect(tuneOpus(sdp, "voice")).toContain("a=fmtp:111 minptime=10;useinbandfec=1;usedtx=1;maxaveragebitrate=64000");
    expect(tuneOpus(sdp, "music")).toContain("a=fmtp:111 minptime=10;stereo=1;sprop-stereo=1;maxaveragebitrate=128000;useinbandfec=1");
    expect(tuneOpus("v=0\r\n", "voice")).toBe("v=0\r\n");
  });

  it("reads devices and sound sharing from the browser", () => {
    expect(deviceKind("Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)")).toBe("phone");
    expect(deviceKind("Mozilla/5.0 (Linux; Android 15; Pixel 7) Mobile")).toBe("phone");
    expect(deviceKind("Mozilla/5.0 (iPad; CPU OS 18_0)")).toBe("tablet");
    expect(deviceKind("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)", 5)).toBe("tablet");
    expect(deviceKind("Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/131")).toBe("laptop");
    // A computer the person marked as a desktop PC, or marked as a laptop; phones and tablets ignore the choice.
    expect(deviceKind("Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/131", 0, "desktop")).toBe("desktop");
    expect(deviceKind("Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/131", 0, "laptop")).toBe("laptop");
    expect(deviceKind("Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)", 5, "desktop")).toBe("phone");
    expect(canShareAudio("Mozilla/5.0 (Windows NT 10.0) Chrome/131 Safari/537.36")).toBe(true);
    expect(canShareAudio("Mozilla/5.0 (Macintosh) Version/18.0 Safari/605.1.15")).toBe(false);
    expect(canShareAudio("Mozilla/5.0 (Windows NT 10.0; rv:133.0) Gecko/20100101 Firefox/133.0")).toBe(false);
  });

  it("maps input level to 0..100 over 60 dB", () => {
    expect(levelFromRms(0)).toBe(0);
    expect(levelFromRms(1)).toBe(100);
    expect(levelFromRms(0.031623)).toBe(50);
  });
});

describe("prefs, shortcuts and display", () => {
  it("keeps only known prefs of the right type", () => {
    const p = parsePrefs(JSON.stringify({ sensitivity: 140, echoCancellation: "yes", noiseSuppression: false, joinMuted: true, volumes: { usr_a: 150 }, mutedForMe: ["usr_b", 3], extra: 1 }));
    expect(p.sensitivity).toBe(100);
    expect(p.noiseSuppression).toBe(false);
    expect(p.echoCancellation).toBe(true);
    expect(p.joinMuted).toBe(true);
    expect(p.mutedForMe).toEqual(["usr_b"]);
    expect(volumeFor(p, "usr_a")).toBe(150);
    expect(volumeFor(p, "usr_c")).toBe(100);
    expect(parsePrefs("not json")).toEqual(DEFAULT_PREFS);
  });

  it("maps Ctrl Shift M and D to mute and deafen", () => {
    const e = { ctrlKey: true, metaKey: false, shiftKey: true, altKey: false };
    expect(voiceShortcut({ ...e, code: "KeyM" })).toBe("mute");
    expect(voiceShortcut({ ...e, code: "KeyD" })).toBe("deafen");
    expect(voiceShortcut({ ...e, shiftKey: false, code: "KeyM" })).toBeNull();
  });

  it("sizes a share by the quality picked: one full-quality layer, bitrate by height, capture capped to fit", () => {
    expect(shareBitrate(1440, "detail")).toBe(12_000_000);
    expect(shareBitrate(1080, "detail")).toBe(8_000_000);
    expect(shareBitrate(720, "detail")).toBe(4_500_000);
    expect(shareBitrate(480, "detail")).toBe(2_200_000);
    expect(shareBitrate(360, "detail")).toBe(1_200_000);
    expect(shareBitrate(1080, "motion")).toBe(12_000_000);
    expect(shareConstraints(720)).toMatchObject({ width: { max: 1280 }, height: { max: 720 }, frameRate: { max: 30 } });
    expect(shareConstraints("auto")).toMatchObject({ width: { max: 2560 }, height: { max: 1440 } });
    expect(shareConstraints(1080, "motion")).toMatchObject({ frameRate: { ideal: 60, max: 60 } });
    const layers = screenLayers("detail", 1080);
    expect(layers).toHaveLength(1);
    expect(layers[0]).toMatchObject({ maxBitrate: 8_000_000, maxFramerate: 30, scaleResolutionDownBy: 1, priority: "high" });
    expect(layers[0]?.rid).toBeUndefined();
  });
  it("fits the meeting grid to the stage: stacked when tall, side by side when wide", () => {
    expect(fitGrid(2, 400, 900)).toMatchObject({ cols: 1, rows: 2, width: 400 });
    expect(fitGrid(2, 1200, 500)).toMatchObject({ cols: 2, rows: 1 });
    expect(fitGrid(4, 1000, 600)).toMatchObject({ cols: 2, rows: 2 });
    expect(fitGrid(1, 1600, 900).width).toBe(1600);
    expect(fitGrid(0, 100, 100).cols).toBe(1);
  });

  it("lists every share in the room, several at once", () => {
    const r = room([
      device("ann", "ann-1", { sharing: { mode: "detail", audio: false } }),
      device("ann", "ann-2", { sharing: { mode: "motion", audio: false } }),
      device("bob", "bob-1"),
      device("me", "me-laptop", { sharing: { mode: "detail", audio: false } }),
    ]);
    const streams = roomStreams(roomPeople(r, "me"), "me-laptop");
    expect(streams.map((s) => [s.deviceId, s.local, s.mode])).toEqual([
      ["ann-1", false, "detail"],
      ["ann-2", false, "motion"],
      ["me-laptop", true, "detail"],
    ]);
  });

  it("formats initials and the call timer", () => {
    expect(initials("Farhan Mahmud")).toBe("FM");
    expect(initials("Dr Monir Uddin")).toBe("DU");
    expect(elapsed("2026-11-21T10:00:00Z", Date.parse("2026-11-21T10:24:15Z"))).toBe("24:15");
    expect(elapsed("2026-11-21T10:00:00Z", Date.parse("2026-11-21T11:02:09Z"))).toBe("1:02:09");
  });
});

describe("a Big Brain room as a meeting link", () => {
  it("builds the project channel's room link and reads it back only on this origin", () => {
    const link = roomLink(projectRoomId("prj_scriptor"), "https://brain.example");
    expect(link).toBe("https://brain.example/voice/?room=ch_scriptor");
    expect(roomIdFromLink(link, "https://brain.example")).toBe("ch_scriptor");
    expect(roomIdFromLink(link, "https://other.example")).toBeNull();
    expect(roomIdFromLink("https://meet.google.com/abc", "https://brain.example")).toBeNull();
    expect(roomIdFromLink("not a link", "https://brain.example")).toBeNull();
  });
});
