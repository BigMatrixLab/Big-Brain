import { describe, expect, it } from "vitest";
import { pickPipTrack } from "./pip";
import { trackKey } from "./transport";

const track = (readyState: "live" | "ended" = "live") => ({ readyState }) as MediaStreamTrack;
const own = (readyState: "live" | "ended" = "live") => ({ getVideoTracks: () => [track(readyState)] }) as unknown as MediaStream;

describe("pickPipTrack", () => {
  it("floats the share being watched", () => {
    const watched = track();
    const snap = { watching: ["dev_b"], deviceId: "dev_a", screen: own(), remote: { [trackKey("dev_b", "screen")]: watched } };
    expect(pickPipTrack(snap)).toBe(watched);
  });
  it("floats this device's own share when nothing is watched", () => {
    const snap = { watching: [], deviceId: "dev_a", screen: own(), remote: {} };
    expect(pickPipTrack(snap)).not.toBeNull();
  });
  it("skips a share whose track has ended, and returns null with no share", () => {
    const snap = { watching: ["dev_b"], deviceId: "dev_a", screen: null, remote: { [trackKey("dev_b", "screen")]: track("ended") } };
    expect(pickPipTrack(snap)).toBeNull();
    expect(pickPipTrack({ watching: [], deviceId: "dev_a", screen: own("ended"), remote: {} })).toBeNull();
  });
  it("does not pick this device's own entry in the watching list as a remote share", () => {
    const snap = { watching: ["dev_a"], deviceId: "dev_a", screen: null, remote: { [trackKey("dev_a", "screen")]: track() } };
    expect(pickPipTrack(snap)).toBeNull();
  });
});
