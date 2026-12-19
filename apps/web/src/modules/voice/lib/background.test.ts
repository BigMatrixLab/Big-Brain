import { describe, expect, it } from "vitest";
import { micNeedsRecovery } from "./background";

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
