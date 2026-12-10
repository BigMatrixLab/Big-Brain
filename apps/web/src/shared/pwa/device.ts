/**
 * What kind of device this is and whether Big-Matrix Ops is installed on it. Decides which reminder the shell shows
 * on entry (see shell/device-prompts.tsx). Everything here reads the browser, so call it only from effects.
 */

type MaybeStandaloneNavigator = Navigator & { standalone?: boolean };

/** A phone or tablet. iPadOS reports itself as a Mac, so touch points tell them apart. */
export function isMobileDevice(): boolean {
  if (typeof navigator === "undefined") return false;
  if (/android|iphone|ipad|ipod|mobile/i.test(navigator.userAgent)) return true;
  return navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1;
}

export function isIosDevice(): boolean {
  if (typeof navigator === "undefined") return false;
  return /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
}

/** True when opened from the Home Screen, Dock or Start menu icon rather than a browser tab. */
export function isInstalledApp(): boolean {
  if (typeof window === "undefined") return false;
  if ((navigator as MaybeStandaloneNavigator).standalone === true) return true;
  return ["standalone", "minimal-ui", "fullscreen"].some((mode) => window.matchMedia(`(display-mode: ${mode})`).matches);
}

export type DevicePrompt = "install" | "notifications";

export interface DeviceFacts {
  mobile: boolean;
  installed: boolean;
  /** `Notification.permission`, or null where the browser has no Notifications API. */
  permission: NotificationPermission | null;
  /** From `pushSupport()`: can this device turn push on right now. */
  push: "supported" | "needs-install" | "unsupported";
}

/**
 * Which reminder to show on entry, if any.
 * - A phone or tablet that has not installed the app: the install reminder (nothing else until it is installed).
 * - Anything else that can do push but has it off: the notifications reminder.
 */
export function chooseDevicePrompt({ mobile, installed, permission, push }: DeviceFacts): DevicePrompt | null {
  if (mobile && !installed) return "install";
  if (push === "supported" && permission !== "granted") return "notifications";
  return null;
}
