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

  it("no longer joins or lists text channel rooms, and leaves out DMs the viewer cannot read", async () => {
    await expect(api.voice.join("ch_scriptor", joinInput("device-0001"))).rejects.toMatchObject({ code: "invalid_input" });
    expect((await api.voice.room("ch_scriptor")).joinProblem).toMatch(/voice channels/);
    const rooms = await api.voice.rooms(["ch_scriptor", "dm_misbah_nadia", "dm_ayesha_nadia"]);
    expect(rooms.map((r) => r.roomId)).toEqual(["dm_misbah_nadia"]);
    await expect(api.voice.join("dm_ayesha_nadia", joinInput("device-0001"))).rejects.toMatchObject({ code: "forbidden" });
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
});
