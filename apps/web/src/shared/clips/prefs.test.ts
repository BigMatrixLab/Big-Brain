import { describe, expect, it } from "vitest";
import { CLIP_PREFS_KEY, DEFAULT_CLIP_PREFS, parseClipPrefs, readClipPrefs, writeClipPrefs } from "./prefs";

function fakeStorage(initial: Record<string, string> = {}) {
  const data = { ...initial };
  return { data, getItem: (k: string) => data[k] ?? null, setItem: (k: string, v: string) => void (data[k] = v) };
}

describe("clip preferences", () => {
  it("defaults both on, under bb:clip-prefs", () => {
    expect(CLIP_PREFS_KEY).toBe("bb:clip-prefs");
    expect(readClipPrefs(null)).toEqual({ autoplay: true, meetingVideo: true });
    expect(parseClipPrefs("not json")).toEqual(DEFAULT_CLIP_PREFS);
    expect(parseClipPrefs('{"autoplay":"no"}')).toEqual(DEFAULT_CLIP_PREFS);
  });
  it("reads each choice on its own", () => {
    expect(parseClipPrefs('{"autoplay":false}')).toEqual({ autoplay: false, meetingVideo: true });
    expect(parseClipPrefs('{"meetingVideo":false}')).toEqual({ autoplay: true, meetingVideo: false });
  });
  it("writes a change and keeps the other choice", () => {
    const storage = fakeStorage();
    writeClipPrefs({ autoplay: false }, storage);
    expect(readClipPrefs(storage)).toEqual({ autoplay: false, meetingVideo: true });
    writeClipPrefs({ meetingVideo: false }, storage);
    expect(JSON.parse(storage.data[CLIP_PREFS_KEY] ?? "{}")).toEqual({ autoplay: false, meetingVideo: false });
  });
  it("survives storage that throws", () => {
    const broken = {
      getItem: () => {
        throw new Error("blocked");
      },
      setItem: () => {
        throw new Error("blocked");
      },
    };
    expect(readClipPrefs(broken)).toEqual(DEFAULT_CLIP_PREFS);
    expect(() => writeClipPrefs({ autoplay: false }, broken)).not.toThrow();
  });
});
