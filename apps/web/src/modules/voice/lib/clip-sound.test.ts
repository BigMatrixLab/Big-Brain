import { describe, expect, it } from "vitest";
import { clipCaption, clipSoundId, clipView, dropRecent, parseClipSoundId, parseRecent, pushRecent, shouldSkipClip, RECENT_CLIPS_MAX } from "./clip-sound";

const on = { soundboardOff: false, soundOff: false, meetingVideo: true, tabVisible: true };

describe("clip sound ids", () => {
  it("round-trips and rejects built-ins and empty ids", () => {
    expect(parseClipSoundId(clipSoundId("abc_1"))).toBe("abc_1");
    expect(parseClipSoundId("chime")).toBeNull();
    expect(parseClipSoundId("clip:")).toBeNull();
    expect(parseClipSoundId("xclip:a")).toBeNull();
  });
});

describe("clip view decision", () => {
  it("plays sound and shows video when everything is on", () => {
    expect(clipView(on)).toEqual({ skip: false, audible: true, visible: true });
  });
  it("skips both for Clear Clutter, deafened or sound elsewhere", () => {
    expect(clipView({ ...on, soundboardOff: true })).toEqual({ skip: true, audible: false, visible: false });
    expect(clipView({ ...on, soundOff: true }).skip).toBe(true);
    expect(shouldSkipClip({ soundboardOff: false, soundOff: false })).toBe(false);
  });
  it("keeps the sound but hides the video when video is off or the tab is hidden", () => {
    expect(clipView({ ...on, meetingVideo: false })).toEqual({ skip: false, audible: true, visible: false });
    expect(clipView({ ...on, tabVisible: false })).toEqual({ skip: false, audible: true, visible: false });
  });
});

describe("recent clips", () => {
  const c = (n: number) => ({ id: `c${n}`, title: `Clip ${n}` });
  it("puts the newest first, de-duplicates and caps at six", () => {
    let list = [c(1), c(2)];
    list = pushRecent(list, c(1));
    expect(list.map((x) => x.id)).toEqual(["c1", "c2"]);
    for (let i = 3; i < 12; i++) list = pushRecent(list, c(i));
    expect(list).toHaveLength(RECENT_CLIPS_MAX);
    expect(list[0]?.id).toBe("c11");
  });
  it("drops a removed clip", () => {
    expect(dropRecent([c(1), c(2)], "c1")).toEqual([c(2)]);
  });
  it("parses stored text defensively", () => {
    expect(parseRecent(null)).toEqual([]);
    expect(parseRecent("nope")).toEqual([]);
    expect(parseRecent('{"a":1}')).toEqual([]);
    expect(parseRecent(JSON.stringify([c(1), { id: 5 }, null, c(1), { id: "", title: "x" }, c(2)]))).toEqual([c(1), c(2)]);
  });
});

describe("clip caption", () => {
  it("names who played what, with fallbacks", () => {
    expect(clipCaption("Farhan", "Welcome")).toBe("Farhan played Welcome");
    expect(clipCaption("", null)).toBe("Someone played a clip");
  });
});
