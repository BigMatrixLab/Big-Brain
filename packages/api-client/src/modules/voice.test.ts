import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createApiClient } from "../client";
import { resetMockSettings, setMockSettings } from "../mock/scenario";
import { resetMockVoice } from "./voice-mock";

const api = createApiClient({ mode: "mock" });
const as = (viewerId: string) => setMockSettings({ scenario: "normal", delayMs: 0, viewerId });

beforeEach(() => {
  resetMockVoice();
  as("usr_misbah");
});
afterEach(() => {
  resetMockSettings();
  resetMockVoice();
});

describe("voice mock", () => {
  it("says voice is set up and shows demo people in project rooms without joining", async () => {
    expect((await api.voice.status()).configured).toBe(true);
    const [scriptor] = await api.voice.rooms(["ch_scriptor", "ch_bangla_nlp"]);
    expect(scriptor?.people.map((p) => p.id)).toEqual(["usr_farhan", "usr_imran"]);
  });

  it("leaves out rooms the viewer cannot read, like the API", async () => {
    const rooms = await api.voice.rooms(["ch_scriptor", "ch_bangla_nlp", "dm_ayesha_nadia"]);
    expect(rooms.map((r) => r.roomId)).toEqual(["ch_scriptor"]);
    await expect(api.voice.join("dm_ayesha_nadia", { deviceId: "device-0001", kind: "laptop", muted: false, status: "online" })).rejects.toMatchObject({ code: "forbidden" });
  });

  it("applies the two-device rule on join", async () => {
    as("usr_tanvir");
    const joined = await api.voice.join("lng_solutions", { deviceId: "device-laptop", kind: "laptop", muted: false, status: "online" });
    expect(joined.handedOff).toEqual(["demo-tanvir-phone"]);
    expect(joined.room.devices.find((d) => d.deviceId === "demo-tanvir-phone")?.soundElsewhere).toBe(true);
  });

  it("lets the project lead moderate and refuses Members", async () => {
    await expect(api.voice.moderate("ch_scriptor", "mute", "usr_imran")).rejects.toMatchObject({ code: "forbidden" });
    as("usr_farhan");
    await api.voice.moderate("ch_scriptor", "mute", "usr_imran");
    const detail = await api.voice.room("ch_scriptor");
    expect(detail.room.devices.find((d) => d.userId === "usr_imran")?.muted).toBe(true);
  });

  it("keeps company channel rooms off until an Admin switches them on", async () => {
    const detail = await api.voice.room("ch_random");
    expect(detail.joinProblem).toMatch(/off/);
    as("usr_rafi");
    expect((await api.voice.updateRoom("ch_random", { enabled: true })).enabled).toBe(true);
  });
});
