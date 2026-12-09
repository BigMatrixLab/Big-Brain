/** Pure rules for the message box, kept out of the components so they can be tested without a browser. */

export interface AttachmentState {
  id: string;
  status?: "uploading" | "ready" | "failed";
}

/** Files that go out with the message: ready ones, or ones with no status. */
export function readyAttachmentIds(attachments: readonly AttachmentState[]): string[] {
  return attachments.filter((a) => !a.status || a.status === "ready").map((a) => a.id);
}

export function isUploading(attachments: readonly AttachmentState[]): boolean {
  return attachments.some((a) => a.status === "uploading");
}

export interface CanSendInput {
  disabled?: boolean;
  sending?: boolean;
  attachments: readonly AttachmentState[];
  /** The box holds text other than blanks. */
  hasText: boolean;
}

/** Not while disabled, sending or uploading; needs text or at least one ready file. */
export function canSend({ disabled, sending, attachments, hasText }: CanSendInput): boolean {
  if (disabled || sending || isUploading(attachments)) return false;
  return hasText || readyAttachmentIds(attachments).length > 0;
}

export const SEND_FAILED_MESSAGE = "Message not sent. Your text is still here; press Enter to try again.";

export function sendErrorMessage(error: unknown): string {
  return error instanceof Error && error.message ? error.message : SEND_FAILED_MESSAGE;
}

export type SendOutcome = { status: "skipped" } | { status: "sent" } | { status: "failed"; message: string };

export interface RunSendInput {
  allowed: boolean;
  text: string;
  ids: readonly string[];
  onSend: (text: string, ids: string[]) => void | Promise<void>;
  /** Empties the box. Called when the send went through, never when it was rejected. */
  clear: () => void;
  setBusy: (busy: boolean) => void;
}

/**
 * Sends once. A plain return clears at once; a promise shows the busy state, clears when it
 * resolves and keeps the text (and returns the error) when it rejects.
 */
export async function runSend({ allowed, text, ids, onSend, clear, setBusy }: RunSendInput): Promise<SendOutcome> {
  const trimmed = text.trim();
  if (!allowed || (trimmed === "" && ids.length === 0)) return { status: "skipped" };
  let result: void | Promise<void>;
  try {
    result = onSend(trimmed, [...ids]);
  } catch (error) {
    return { status: "failed", message: sendErrorMessage(error) };
  }
  if (!result || typeof (result as Promise<void>).then !== "function") {
    clear();
    return { status: "sent" };
  }
  setBusy(true);
  try {
    await result;
    clear();
    return { status: "sent" };
  } catch (error) {
    return { status: "failed", message: sendErrorMessage(error) };
  } finally {
    setBusy(false);
  }
}

/** What a key press means in the plain box shown while the editor loads. */
export type KeyIntent = "suggestion" | "submit" | "cancel" | "editLast" | null;

export interface KeyInput {
  key: string;
  shiftKey: boolean;
  altKey: boolean;
  ctrlKey: boolean;
  metaKey: boolean;
  composing: boolean;
}

export function keyIntent(
  event: KeyInput,
  state: { suggestionsOpen: boolean; empty: boolean; canEditLast: boolean; canCancel: boolean },
): KeyIntent {
  if (event.composing) return null;
  if (state.suggestionsOpen && ["ArrowUp", "ArrowDown", "Enter", "Tab", "Escape"].includes(event.key)) return "suggestion";
  const mod = event.ctrlKey || event.metaKey;
  if (event.key === "Escape" && state.canCancel) return "cancel";
  if (event.key === "ArrowUp" && state.empty && state.canEditLast && !event.altKey && !event.shiftKey && !mod) return "editLast";
  if (event.key === "Enter" && !event.shiftKey && !event.altKey && !mod) return "submit";
  return null;
}

export const MENTION_AT_CARET = /(^|\s)@([\p{L}\p{N}_.-]*)$/u;
export const EMOJI_AT_CARET = /(^|\s):([a-z0-9_+-]+)$/i;

/** The "@query" and ":query" being typed just before the caret, or null. */
export function detectTriggers(text: string, caret: number): { mention: string | null; emoji: string | null } {
  const before = text.slice(0, caret);
  return { mention: MENTION_AT_CARET.exec(before)?.[2] ?? null, emoji: EMOJI_AT_CARET.exec(before)?.[2] ?? null };
}

/** Replaces the pattern match before the caret (or inserts at the caret when there is none). */
export function replaceBeforeCaret(
  value: string,
  caret: number,
  pattern: RegExp,
  replacement: string,
): { value: string; caret: number } {
  const before = value.slice(0, caret);
  const match = pattern.exec(before);
  const start = match ? caret - match[0].length + (match[1]?.length ?? 0) : caret;
  return { value: value.slice(0, start) + replacement + value.slice(caret), caret: start + replacement.length };
}

/** Text to put in the box for a conversation, and whether to say "Draft restored". */
export function restoreDraft(drafts: ReadonlyMap<string, string>, key: string): { initialText: string; restored: boolean } {
  const saved = drafts.get(key);
  return saved ? { initialText: saved, restored: true } : { initialText: "", restored: false };
}

/** Keeps a draft while there is text, drops it when the box is empty. */
export function storeDraft(drafts: Map<string, string>, key: string, text: string): void {
  if (text.trim()) drafts.set(key, text);
  else drafts.delete(key);
}
