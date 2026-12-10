import { describe, expect, it } from "vitest";
import type { VoiceChannel } from "@big-brain/types";
import { preferredRoom } from "../lib/online-room";

const room = (id: string, over: Partial<VoiceChannel> = {}) => ({ id, name: id, projectId: null, projectName: null, entityScope: null, enabled: true, ...over }) as VoiceChannel;

describe("preferredRoom", () => {
  const rooms = [room("lng_scriptor", { projectId: "prj_scriptor" }), room("lng_lab", { entityScope: "lab" }), room("lng_all"), room("lng_off", { enabled: false })];

  it("uses the project's own room, else one for everyone", () => {
    expect(preferredRoom(rooms, "prj_scriptor")?.id).toBe("lng_scriptor");
    expect(preferredRoom(rooms, "")?.id).toBe("lng_all");
    expect(preferredRoom(rooms, "prj_other")?.id).toBe("lng_all");
  });

  it("skips switched off rooms and falls back to the first one on", () => {
    expect(preferredRoom([room("lng_off", { enabled: false }), room("lng_lab", { entityScope: "lab" })], "")?.id).toBe("lng_lab");
    expect(preferredRoom([room("lng_off", { enabled: false })], "")).toBeUndefined();
  });
});
