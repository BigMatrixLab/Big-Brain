import { describe, expect, it } from "vitest";
import { markClipAutoplay, peekClipAutoplay, shouldAutoplayClip, takeClipAutoplay, type AutoplayInput } from "./clip-autoplay";

const ok: AutoplayInput = {
  live: true,
  ageMs: 1_000,
  isOpenConversation: true,
  visible: true,
  isSender: false,
  prefAutoplay: true,
  inCall: false,
  recentClipAt: null,
  now: 100_000,
};
const plays = (over: Partial<AutoplayInput> = {}) => shouldAutoplayClip({ ...ok, ...over });

describe("shouldAutoplayClip", () => {
  it("plays a fresh live clip from someone else", () => expect(plays()).toBe(true));
  it("never plays history", () => expect(plays({ live: false })).toBe(false));
  it("does not play a live clip older than 15 seconds", () => {
    expect(plays({ ageMs: 15_000 })).toBe(true);
    expect(plays({ ageMs: 15_001 })).toBe(false);
  });
  it("needs the open conversation and a visible page", () => {
    expect(plays({ isOpenConversation: false })).toBe(false);
    expect(plays({ visible: false })).toBe(false);
  });
  it("does not play for the sender", () => expect(plays({ isSender: true })).toBe(false));
  it("respects the setting", () => expect(plays({ prefAutoplay: false })).toBe(false));
  it("stays quiet during a meeting", () => expect(plays({ inCall: true })).toBe(false));
  it("stays quiet for reduced motion", () => expect(plays({ reducedMotion: true })).toBe(false));
  it("lets only the first clip of a burst play", () => {
    expect(plays({ recentClipAt: 98_500 })).toBe(false);
    expect(plays({ recentClipAt: 97_000 })).toBe(true);
    expect(plays({ recentClipAt: 90_000 })).toBe(true);
  });
});

describe("decided clips", () => {
  it("is taken once", () => {
    markClipAutoplay("m1", 1_000);
    expect(takeClipAutoplay("m1", 2_000)).toBe(true);
    expect(takeClipAutoplay("m1", 2_000)).toBe(false);
  });
  it("expires when it never mounted in time", () => {
    markClipAutoplay("m2", 1_000);
    expect(takeClipAutoplay("m2", 1_000 + 16_000)).toBe(false);
  });
  it("is false for an unknown message", () => expect(takeClipAutoplay("nope")).toBe(false));
  it("can be peeked without using it up", () => {
    markClipAutoplay("m3", 1_000);
    expect(peekClipAutoplay("m3", 2_000)).toBe(true);
    expect(peekClipAutoplay("m3", 2_000)).toBe(true);
    expect(takeClipAutoplay("m3", 2_000)).toBe(true);
    expect(peekClipAutoplay("m3", 2_000)).toBe(false);
  });
});
