/*
 * Keeps a phone's screen awake during a call: a sleeping screen is when the browser pauses the page and its
 * microphone. The browser lets go of the lock whenever the page is hidden, so it is asked for again on return.
 * Only phones and tablets (a touch screen as the main pointer); a computer does not need it.
 */

type Sentinel = { release: () => Promise<void> };
type WakeLockApi = { request: (type: "screen") => Promise<Sentinel> };

export function isTouchDevice(): boolean {
  return typeof window !== "undefined" && typeof window.matchMedia === "function" && window.matchMedia("(pointer: coarse)").matches;
}

/** Starts holding the lock. Returns a function that stops. Does nothing where the browser has no wake lock. */
export function holdScreenAwake(): () => void {
  const api = typeof navigator !== "undefined" ? (navigator as Navigator & { wakeLock?: WakeLockApi }).wakeLock : undefined;
  if (!api || !isTouchDevice()) return () => undefined;
  let sentinel: Sentinel | null = null;
  let stopped = false;
  const take = () => {
    if (stopped || sentinel || document.visibilityState !== "visible") return;
    api
      .request("screen")
      .then((s) => {
        if (stopped) void s.release().catch(() => undefined);
        else sentinel = s;
      })
      .catch(() => undefined);
  };
  const onVisible = () => {
    // Released by the browser while hidden: forget it and ask again.
    sentinel = null;
    take();
  };
  document.addEventListener("visibilitychange", onVisible);
  take();
  return () => {
    stopped = true;
    document.removeEventListener("visibilitychange", onVisible);
    const s = sentinel;
    sentinel = null;
    if (s) void s.release().catch(() => undefined);
  };
}
