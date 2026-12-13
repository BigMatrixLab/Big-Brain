/** Keyboard shortcut rules for the shell. Pure, so they are unit tested. */

/** Second key after "g", and the nav label it opens. */
export const GO_TO_KEYS: Record<string, string> = {
  h: "Home",
  p: "Projects",
  c: "Communications",
  l: "Log Book",
};

/** How long "g" waits for its second key. */
export const SEQUENCE_MS = 1500;

interface KeyLike {
  key: string;
  ctrlKey: boolean;
  metaKey: boolean;
  altKey: boolean;
  shiftKey?: boolean;
}

/** True while the person is typing, so single-key shortcuts never fire. */
export function isTypingTarget(target: EventTarget | null): boolean {
  if (!target || typeof (target as Element).closest !== "function") return false;
  const el = target as HTMLElement;
  if (el.isContentEditable) return true;
  return el.closest("input, textarea, select, [contenteditable='true'], [role='textbox'], [role='combobox']") !== null;
}

/** Ctrl+K, or Cmd+K on a Mac. */
export function isCommandMenuKey(event: KeyLike): boolean {
  return event.key.toLowerCase() === "k" && (event.ctrlKey || event.metaKey) && !event.altKey && !event.shiftKey;
}

/** A plain key with no Ctrl, Cmd or Alt (Shift is allowed, for "?"). */
export function isPlainKey(event: KeyLike): boolean {
  return !event.ctrlKey && !event.metaKey && !event.altKey;
}

/**
 * Follows "g then x" sequences. Feed it each plain key press; it returns the
 * nav label to open when a sequence completes, or null.
 */
export function createSequenceTracker(now: () => number = Date.now) {
  let pendingSince: number | null = null;
  return (key: string): string | null => {
    const lower = key.toLowerCase();
    if (pendingSince !== null && now() - pendingSince <= SEQUENCE_MS) {
      pendingSince = null;
      return GO_TO_KEYS[lower] ?? null;
    }
    pendingSince = lower === "g" ? now() : null;
    return null;
  };
}
