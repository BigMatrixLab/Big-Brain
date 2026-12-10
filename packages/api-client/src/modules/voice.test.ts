import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createApiClient } from "../client";
import { resetMockSettings, setMockSettings } from "../mock/scenario";
import { resetMockVoice } from "./voice-mock";

const api = createApiClient({ mode: "mock" });
const as = (viewerId: string) => setMockSettings({ scenario: "normal", delayMs: 0, viewerId });
const joinInput = (deviceId: string) => ({ deviceId, kind: "laptop" as const, muted: false, status: "online" as const });

beforeEach(() => {
  resetMockVoice();
  as("usr_misbah");
});
afterEach(() => {
  resetMockSettings();
  resetMockVoice();
});

describe("voice mock", () => {
  it("says voice is set up and lists the viewer's voice channels with demo people inside", async () => {
    expect((await api.voice.status()).configured).toBe(true);
    const channels = await api.voice.channels();
    // usr_misbah is in Scriptor and Ledger Mobile; lounges are for everyone.
    expect(channels.map((c) => c.id)).toEqual(["lng_ledger", "lng_scriptor", "lng_lab", "lng_solutions"]);
    const scriptor = channels.find((c) => c.id === "lng_scriptor");
    expect(scriptor).toMatchObject({ name: "Scriptor", projectId: "prj_scriptor", projectName: "Scriptor", entityScope: "solutions", enabled: true });
    expect(scriptor?.summary.people.map((p) => p.id)).toEqual(["usr_farhan", "usr_imran"]);
  });

  it("shows every voice channel to Admins, and project ones only to members", async () => {
    as("usr_tanvir");
    expect((await api.voice.channels()).map((c) => c.id)).toEqual(["lng_bangla_nlp", "lng_ledger", "lng_monsoon", "lng_scriptor", "lng_website", "lng_lab", "lng_solutions"]);
    as("usr_nadia");
    const bangla = (await api.voice.channels()).find((c) => c.id === "lng_bangla_nlp");
    expect(bangla?.summary.people.map((p) => p.id)).toEqual(["usr_tahmina", "usr_ayesha", "usr_nadia"]);
    await expect(api.voice.join("lng_scriptor", joinInput("device-0002"))).rejects.toMatchObject({ code: "forbidden" });
  });

  it("joins a text channel as a huddle, lists it, and leaves out DMs the viewer cannot read", async () => {
    expect((await api.voice.room("ch_scriptor")).joinProblem).toBeNull();
    const rooms = await api.voice.rooms(["ch_scriptor", "dm_misbah_nadia", "dm_ayesha_nadia"]);
    expect(rooms.map((r) => r.roomId)).toEqual(["ch_scriptor", "dm_misbah_nadia"]);
    const joined = await api.voice.join("ch_scriptor", joinInput("device-0001"));
    expect(joined.room.devices.some((d) => d.userId === "usr_misbah")).toBe(true);
    await expect(api.voice.join("dm_ayesha_nadia", joinInput("device-0003"))).rejects.toMatchObject({ code: "forbidden" });
  });

  it("applies the two-device rule on join", async () => {
    as("usr_tanvir");
    const joined = await api.voice.join("lng_solutions", joinInput("device-laptop"));
    expect(joined.handedOff).toEqual(["demo-tanvir-phone"]);
    expect(joined.room.devices.find((d) => d.deviceId === "demo-tanvir-phone")?.soundElsewhere).toBe(true);
  });

  it("lets the project lead moderate and refuses Members", async () => {
    await expect(api.voice.moderate("lng_scriptor", "mute", "usr_imran")).rejects.toMatchObject({ code: "forbidden" });
    as("usr_farhan");
    await api.voice.moderate("lng_scriptor", "mute", "usr_imran");
    const detail = await api.voice.room("lng_scriptor");
    expect(detail.room.devices.find((d) => d.userId === "usr_imran")?.muted).toBe(true);
  });

  it("lets only Admins create, rename, reorder and remove voice channels", async () => {
    await expect(api.voice.createChannel({ name: "Standup" })).rejects.toMatchObject({ code: "forbidden" });
    as("usr_rafi");
    const made = await api.voice.createChannel({ name: "Scriptor pairing", projectId: "prj_scriptor" });
    // Scriptor's demo channel sits at position 3 (projects by name), so the new one goes after it.
    expect(made).toMatchObject({ projectId: "prj_scriptor", entityScope: "solutions", position: 4 });
    expect((await api.voice.updateRoom(made.id, { name: "Pairing", position: 3 })).name).toBe("Pairing");
    as("usr_misbah");
    expect((await api.voice.channels()).some((c) => c.id === made.id && c.position === 3)).toBe(true);
    await expect(api.voice.deleteChannel(made.id)).rejects.toMatchObject({ code: "forbidden" });
    as("usr_rafi");
    await api.voice.deleteChannel(made.id);
    expect((await api.voice.channels()).some((c) => c.id === made.id)).toBe(false);
  });

  it("keeps a voice channel for an entity to that entity's people", async () => {
    as("usr_rafi");
    const lab = await api.voice.createChannel({ name: "Lab standup", entityScope: "lab" });
    as("usr_nadia");
    expect((await api.voice.channels()).some((c) => c.id === lab.id)).toBe(true);
    as("usr_misbah");
    expect((await api.voice.channels()).some((c) => c.id === lab.id)).toBe(false);
  });

  it("lets Admins make a room invite only and block people, sending blocked people out", async () => {
    await expect(api.voice.roomAccess("lng_bangla_nlp")).rejects.toMatchObject({ code: "forbidden" });
    as("usr_tanvir");
    expect((await api.voice.roomAccess("lng_lab")).audience).toBe("everyone");
    const invite = await api.voice.setRoomAccess("lng_lab", { audience: "people", allowedIds: ["usr_nadia"], blockedIds: [] });
    expect(invite).toMatchObject({ audience: "people" });
    expect(invite.allowed.map((p) => p.id)).toEqual(["usr_nadia"]);
    as("usr_misbah");
    expect((await api.voice.channels()).some((c) => c.id === "lng_lab")).toBe(false);
    as("usr_nadia");
    expect((await api.voice.channels()).find((c) => c.id === "lng_lab")?.inviteOnly).toBe(true);

    // Nadia is in Bangla NLP Corpus in the demo: blocking her sends her out.
    as("usr_tanvir");
    await api.voice.setRoomAccess("lng_bangla_nlp", { audience: "project", projectId: "prj_bangla_nlp", allowedIds: [], blockedIds: ["usr_nadia"] });
    expect((await api.voice.room("lng_bangla_nlp")).room.devices.some((d) => d.userId === "usr_nadia")).toBe(false);
    await expect(api.voice.setRoomAccess("lng_lab", { audience: "everyone", allowedIds: [], blockedIds: ["usr_tanvir"] })).rejects.toMatchObject({ code: "invalid_input" });
    as("usr_nadia");
    await expect(api.voice.room("lng_bangla_nlp")).rejects.toMatchObject({ code: "forbidden" });
  });
});

describe("voice channel chat (mock)", () => {
  const events = (roomId: string, deviceId: string) => {
    const got: import("@big-brain/types").VoiceRoomEvent[] = [];
    const conn = api.voice.connectRoom(roomId, deviceId, "token", { onEvent: (e) => got.push(e), onStatus: () => undefined });
    return { got, conn };
  };
  const tick = () => new Promise((r) => setTimeout(r, 5));

  it("sends the chat so far on connect, delivers new messages, and deletes the chat when the room empties", async () => {
    as("usr_misbah");
    await api.voice.join("lng_lab", joinInput("device-chat"));
    const a = events("lng_lab", "device-chat");
    await tick();
    expect(a.got.find((e) => e.type === "chat_history")).toEqual({ type: "chat_history", messages: [] });
    a.conn.send({ type: "chat", text: "  Back in five  " });
    a.conn.send({ type: "chat", text: "   " });
    await tick();
    const sent = a.got.filter((e) => e.type === "chat");
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({ message: { userId: "usr_misbah", text: "Back in five" } });
    a.conn.close();
    await api.voice.leave("lng_lab", "device-chat");
    await api.voice.join("lng_lab", joinInput("device-chat-2"));
    const b = events("lng_lab", "device-chat-2");
    await tick();
    expect(b.got.find((e) => e.type === "chat_history")).toEqual({ type: "chat_history", messages: [] });
    b.conn.close();
  });

  it("has no chat in a DM call", async () => {
    await api.voice.join("dm_misbah_nadia", joinInput("device-dm"));
    const c = events("dm_misbah_nadia", "device-dm");
    await tick();
    expect(c.got.some((e) => e.type === "chat_history")).toBe(false);
    c.conn.close();
  });
});

describe("stage, hands and presence (mock)", () => {
  const tick = () => new Promise((r) => setTimeout(r, 5));

  it("keeps the audience muted until invited, with raised hands", async () => {
    as("usr_misbah");
    await api.voice.join("lng_scriptor", joinInput("device-aud"));
    const conn = api.voice.connectRoom("lng_scriptor", "device-aud", "t", { onEvent: () => undefined, onStatus: () => undefined });
    await expect(api.voice.stage("lng_scriptor", "start")).rejects.toMatchObject({ code: "forbidden" });
    as("usr_farhan");
    const started = await api.voice.stage("lng_scriptor", "start");
    expect(started).toMatchObject({ stage: true, speakerIds: ["usr_farhan"] });
    expect(started.devices.find((d) => d.deviceId === "device-aud")?.muted).toBe(true);
    as("usr_misbah");
    conn.send({ type: "state", muted: false });
    conn.send({ type: "hand", raised: true });
    await tick();
    let room = (await api.voice.room("lng_scriptor")).room;
    expect(room.devices.find((d) => d.deviceId === "device-aud")?.muted).toBe(true);
    expect(room.hands.map((h) => h.userId)).toEqual(["usr_misbah"]);
    as("usr_farhan");
    room = await api.voice.stage("lng_scriptor", "invite", "usr_misbah");
    expect(room).toMatchObject({ speakerIds: ["usr_farhan", "usr_misbah"], hands: [] });
    as("usr_misbah");
    conn.send({ type: "state", muted: false });
    await tick();
    expect((await api.voice.room("lng_scriptor")).room.devices.find((d) => d.deviceId === "device-aud")?.muted).toBe(false);
    conn.close();
  });

  it("pushes presence: the full list first, then each change", async () => {
    as("usr_misbah");
    const got: import("@big-brain/types").VoicePresenceEvent[] = [];
    const stop = api.voice.connectPresence((e) => got.push(e));
    await tick();
    expect(got[0]?.full).toBe(true);
    expect(got[0]?.rooms.lng_scriptor?.map((p) => p.id)).toEqual(["usr_farhan", "usr_imran"]);
    await api.voice.join("lng_scriptor", joinInput("device-pres"));
    await tick();
    expect(got.at(-1)?.rooms.lng_scriptor?.map((p) => p.id)).toContain("usr_misbah");
    stop();
  });
});
