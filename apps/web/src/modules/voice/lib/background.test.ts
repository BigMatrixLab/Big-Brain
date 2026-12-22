import { describe, expect, it, vi } from "vitest";
import { micNeedsRecovery, setCallAudioSession, waitForMic } from "./background";

/** A microphone track that can be muted, unmuted and ended by the test. */
function fakeTrack(state: { readyState: "live" | "ended"; muted: boolean }) {
  const listeners = new Map<string, Set<() => void>>();
  return {
    get readyState() {
      return state.readyState;
    },
    get muted() {
      return state.muted;
    },
    addEventListener: (type: string, fn: () => void) => listeners.set(type, (listeners.get(type) ?? new Set()).add(fn)),
    removeEventListener: (type: string, fn: () => void) => listeners.get(type)?.delete(fn),
    fire(type: "unmute" | "ended") {
      if (type === "unmute") state.muted = false;
      else state.readyState = "ended";
      for (const fn of listeners.get(type) ?? []) fn();
    },
    listening: () => [...listeners.values()].reduce((n, s) => n + s.size, 0),
  } as unknown as MediaStreamTrack & { fire(type: "unmute" | "ended"): void; listening(): number };
}

describe("waitForMic", () => {
  it("is true at once for a live, sending microphone and false at once for an ended one", async () => {
    expect(await waitForMic(fakeTrack({ readyState: "live", muted: false }), 1000)).toBe(true);
    expect(await waitForMic(fakeTrack({ readyState: "ended", muted: false }), 1000)).toBe(false);
  });

  it("waits for the phone to hand a paused microphone back", async () => {
    vi.useFakeTimers();
    try {
      const track = fakeTrack({ readyState: "live", muted: true });
      const result = waitForMic(track, 1500);
      await vi.advanceTimersByTimeAsync(400);
      track.fire("unmute");
      expect(await result).toBe(true);
      expect(track.listening()).toBe(0);
    } finally {
      vi.useRealTimers();
    }
  });

  it("gives up when it stays silent, or ends, so the microphone is opened again", async () => {
    vi.useFakeTimers();
    try {
      const silent = fakeTrack({ readyState: "live", muted: true });
      const waited = waitForMic(silent, 1500);
      await vi.advanceTimersByTimeAsync(1500);
      expect(await waited).toBe(false);
      const ending = fakeTrack({ readyState: "live", muted: true });
      const ended = waitForMic(ending, 1500);
      ending.fire("ended");
      expect(await ended).toBe(false);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("setCallAudioSession", () => {
  it("asks Safari for play-and-record during a call and gives the choice back after", () => {
    const g = globalThis as unknown as { navigator?: unknown };
    const before = g.navigator;
    const audioSession = { type: "auto" };
    Object.defineProperty(globalThis, "navigator", { configurable: true, value: { audioSession } });
    try {
      setCallAudioSession(true);
      expect(audioSession.type).toBe("play-and-record");
      setCallAudioSession(false);
      expect(audioSession.type).toBe("auto");
    } finally {
      Object.defineProperty(globalThis, "navigator", { configurable: true, value: before });
    }
  });

  it("does nothing where there is no Audio Session API", () => {
    const g = globalThis as unknown as { navigator?: unknown };
    const before = g.navigator;
    Object.defineProperty(globalThis, "navigator", { configurable: true, value: {} });
    try {
      expect(() => setCallAudioSession(true)).not.toThrow();
    } finally {
      Object.defineProperty(globalThis, "navigator", { configurable: true, value: before });
    }
  });
});

describe("micNeedsRecovery", () => {
  it("is false with no microphone or a live one", () => {
    expect(micNeedsRecovery(null)).toBe(false);
    expect(micNeedsRecovery({ readyState: "live", muted: false })).toBe(false);
  });
  it("is true when the browser ended it or left it silent", () => {
    expect(micNeedsRecovery({ readyState: "ended", muted: false })).toBe(true);
    expect(micNeedsRecovery({ readyState: "live", muted: true })).toBe(true);
  });
});

describe("keepCallAlive", () => {
  it("calls onHide when the page goes to the background and onReturn when it is back", async () => {
    const { keepCallAlive } = await import("./background");
    const listeners = new Map<string, () => void>();
    let visibility = "visible";
    const fakeDoc = {
      addEventListener: (type: string, fn: () => void) => listeners.set(type, fn),
      removeEventListener: (type: string) => listeners.delete(type),
      get visibilityState() {
        return visibility;
      },
    };
    const calls: string[] = [];
    const g = globalThis as unknown as { document?: unknown; window?: unknown };
    const before = { document: g.document, window: g.window };
    g.document = fakeDoc;
    g.window = { addEventListener: () => undefined, removeEventListener: () => undefined };
    try {
      const stop = keepCallAlive({ title: "t", onReturn: () => calls.push("return"), onHide: () => calls.push("hide"), onToggleMic: () => undefined, onHangUp: () => undefined });
      visibility = "hidden";
      listeners.get("visibilitychange")?.();
      visibility = "visible";
      listeners.get("visibilitychange")?.();
      stop();
      expect(calls).toEqual(["hide", "return"]);
      expect(listeners.size).toBe(0);
    } finally {
      g.document = before.document;
      g.window = before.window;
    }
  });
});

describe("keepCallAlive picture in picture", () => {
  it("registers the enterpictureinpicture action when asked, and removes it on stop", async () => {
    const { keepCallAlive } = await import("./background");
    const handlers = new Map<string, unknown>();
    const g = globalThis as unknown as { document?: unknown; window?: unknown; navigator?: unknown; MediaMetadata?: unknown };
    const before = { document: g.document, window: g.window, navigator: g.navigator, MediaMetadata: g.MediaMetadata };
    g.document = { addEventListener: () => undefined, removeEventListener: () => undefined, visibilityState: "visible" };
    g.window = { addEventListener: () => undefined, removeEventListener: () => undefined };
    g.MediaMetadata = class {};
    Object.defineProperty(globalThis, "navigator", {
      configurable: true,
      value: { mediaSession: { setActionHandler: (a: string, h: unknown) => (h ? handlers.set(a, h) : handlers.delete(a)), metadata: null, playbackState: "none" } },
    });
    try {
      const pip = () => undefined;
      const stop = keepCallAlive({ title: "t", onReturn: () => undefined, onToggleMic: () => undefined, onHangUp: () => undefined, onEnterPip: pip });
      expect(handlers.get("enterpictureinpicture")).toBe(pip);
      stop();
      expect(handlers.has("enterpictureinpicture")).toBe(false);
    } finally {
      g.document = before.document;
      g.window = before.window;
      g.MediaMetadata = before.MediaMetadata;
      Object.defineProperty(globalThis, "navigator", { configurable: true, value: before.navigator });
    }
  });
});
