/* When a clip in the log may start playing by itself. Pure rules plus a tiny store of "decided at arrival" ids. */

/** A live clip older than this (by its createdAt) is treated like history. */
export const AUTOPLAY_MAX_AGE_MS = 15_000;
/** A second clip arriving this soon after another one does not play. */
export const AUTOPLAY_BURST_MS = 3_000;

export interface AutoplayInput {
  /** Arrived over the socket during this page session (not loaded as history). */
  live: boolean;
  /** Milliseconds since the message was created. */
  ageMs: number;
  /** The message is in the conversation that is open on screen. */
  isOpenConversation: boolean;
  /** The document is visible (tab in front). */
  visible: boolean;
  /** The viewer sent it. */
  isSender: boolean;
  /** Settings, Appearance: Play clips automatically. */
  prefAutoplay: boolean;
  /** The viewer is in a meeting or call. */
  inCall: boolean;
  /** When the previous live clip arrived (epoch ms), or null. */
  recentClipAt: number | null;
  /** Reduced-motion users get the poster and a Play button. */
  reducedMotion?: boolean;
  /** Epoch ms now. Defaults to Date.now(). */
  now?: number;
}

export function shouldAutoplayClip(input: AutoplayInput): boolean {
  const now = input.now ?? Date.now();
  if (!input.live || input.ageMs > AUTOPLAY_MAX_AGE_MS) return false;
  if (!input.isOpenConversation || !input.visible) return false;
  if (input.isSender || !input.prefAutoplay || input.inCall || input.reducedMotion) return false;
  if (input.recentClipAt !== null && now - input.recentClipAt < AUTOPLAY_BURST_MS) return false;
  return true;
}

/** Message ids decided to autoplay, with when. A row reads this once when it first mounts. */
const decided = new Map<string, number>();

export function markClipAutoplay(messageId: string, now = Date.now()): void {
  decided.set(messageId, now);
}

/** True once for a message decided to autoplay and still fresh; later calls (remounts, scrolling back) say false. */
export function takeClipAutoplay(messageId: string, now = Date.now()): boolean {
  const at = decided.get(messageId);
  if (at === undefined) return false;
  decided.delete(messageId);
  return now - at <= AUTOPLAY_MAX_AGE_MS;
}

/** Like `takeClipAutoplay` without using it up, safe to call while rendering. */
export function peekClipAutoplay(messageId: string, now = Date.now()): boolean {
  const at = decided.get(messageId);
  return at !== undefined && now - at <= AUTOPLAY_MAX_AGE_MS;
}
