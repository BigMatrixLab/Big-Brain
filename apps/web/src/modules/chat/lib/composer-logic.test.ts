import { describe, expect, it, vi } from "vitest";
import {
  EMOJI_AT_CARET,
  MENTION_AT_CARET,
  canSend,
  detectTriggers,
  keyIntent,
  readyAttachmentIds,
  replaceBeforeCaret,
  restoreDraft,
  runSend,
  storeDraft,
} from "./composer-logic";

const key = (over: Partial<Parameters<typeof keyIntent>[0]> = {}) => ({
  key: "Enter",
  shiftKey: false,
  altKey: false,
  ctrlKey: false,
  metaKey: false,
  composing: false,
  ...over,
});
const state = { suggestionsOpen: false, empty: false, canEditLast: true, canCancel: false };

describe("canSend", () => {
  it("needs text or a ready file", () => {
    expect(canSend({ attachments: [], hasText: false })).toBe(false);
    expect(canSend({ attachments: [], hasText: true })).toBe(true);
    expect(canSend({ attachments: [{ id: "a", status: "ready" }], hasText: false })).toBe(true);
    expect(canSend({ attachments: [{ id: "a" }], hasText: false })).toBe(true);
  });
  it("is blocked while uploading, sending or disabled", () => {
    expect(canSend({ attachments: [{ id: "a", status: "uploading" }], hasText: true })).toBe(false);
    expect(canSend({ attachments: [], hasText: true, sending: true })).toBe(false);
    expect(canSend({ attachments: [], hasText: true, disabled: true })).toBe(false);
  });
  it("does not count failed files", () => {
    expect(canSend({ attachments: [{ id: "a", status: "failed" }], hasText: false })).toBe(false);
    expect(readyAttachmentIds([{ id: "a", status: "failed" }, { id: "b" }, { id: "c", status: "ready" }])).toEqual(["b", "c"]);
  });
});

describe("runSend", () => {
  const base = { allowed: true, text: "  hi  ", ids: ["f1"] };
  it("clears at once when onSend returns nothing", async () => {
    const clear = vi.fn();
    const onSend = vi.fn();
    const out = await runSend({ ...base, onSend, clear, setBusy: vi.fn() });
    expect(onSend).toHaveBeenCalledWith("hi", ["f1"]);
    expect(clear).toHaveBeenCalledOnce();
    expect(out).toEqual({ status: "sent" });
  });
  it("clears after a promise resolves and shows busy meanwhile", async () => {
    const setBusy = vi.fn();
    const clear = vi.fn();
    await runSend({ ...base, onSend: () => Promise.resolve(), clear, setBusy });
    expect(setBusy.mock.calls).toEqual([[true], [false]]);
    expect(clear).toHaveBeenCalledOnce();
  });
  it("keeps the text and returns the error when the send is rejected", async () => {
    const clear = vi.fn();
    const out = await runSend({ ...base, onSend: () => Promise.reject(new Error("Offline")), clear, setBusy: vi.fn() });
    expect(clear).not.toHaveBeenCalled();
    expect(out).toEqual({ status: "failed", message: "Offline" });
  });
  it("uses a default message when the rejection has none", async () => {
    const out = await runSend({ ...base, onSend: () => Promise.reject("x"), clear: vi.fn(), setBusy: vi.fn() });
    expect(out.status === "failed" && out.message).toContain("Your text is still here");
  });
  it("skips when not allowed or when there is nothing to send", async () => {
    const onSend = vi.fn();
    expect((await runSend({ ...base, allowed: false, onSend, clear: vi.fn(), setBusy: vi.fn() })).status).toBe("skipped");
    expect((await runSend({ allowed: true, text: "  ", ids: [], onSend, clear: vi.fn(), setBusy: vi.fn() })).status).toBe("skipped");
    expect(onSend).not.toHaveBeenCalled();
  });
  it("sends files alone", async () => {
    const onSend = vi.fn();
    await runSend({ allowed: true, text: "", ids: ["f"], onSend, clear: vi.fn(), setBusy: vi.fn() });
    expect(onSend).toHaveBeenCalledWith("", ["f"]);
  });
});

describe("keyIntent", () => {
  it("Enter sends, Shift+Enter does not", () => {
    expect(keyIntent(key(), state)).toBe("submit");
    expect(keyIntent(key({ shiftKey: true }), state)).toBeNull();
    expect(keyIntent(key({ ctrlKey: true }), state)).toBeNull();
  });
  it("ignores keys during IME composition", () => {
    expect(keyIntent(key({ composing: true }), state)).toBeNull();
  });
  it("hands menu keys to an open suggestion menu", () => {
    for (const k of ["ArrowUp", "ArrowDown", "Enter", "Tab", "Escape"]) {
      expect(keyIntent(key({ key: k }), { ...state, suggestionsOpen: true })).toBe("suggestion");
    }
  });
  it("ArrowUp in an empty box edits the last message", () => {
    expect(keyIntent(key({ key: "ArrowUp" }), { ...state, empty: true })).toBe("editLast");
    expect(keyIntent(key({ key: "ArrowUp" }), state)).toBeNull();
    expect(keyIntent(key({ key: "ArrowUp" }), { ...state, empty: true, canEditLast: false })).toBeNull();
  });
  it("Escape cancels only when there is something to cancel", () => {
    expect(keyIntent(key({ key: "Escape" }), { ...state, canCancel: true })).toBe("cancel");
    expect(keyIntent(key({ key: "Escape" }), state)).toBeNull();
  });
});

describe("triggers and completion", () => {
  it("finds @ and : queries before the caret", () => {
    expect(detectTriggers("hi @ma", 6)).toEqual({ mention: "ma", emoji: null });
    expect(detectTriggers("ok :smi", 7)).toEqual({ mention: null, emoji: "smi" });
    expect(detectTriggers("mail@x", 6).mention).toBeNull();
    expect(detectTriggers("hi @ma there", 6).mention).toBe("ma");
  });
  it("replaces the query with the handle or emoji", () => {
    expect(replaceBeforeCaret("hi @ma", 6, MENTION_AT_CARET, "@maya ")).toEqual({ value: "hi @maya ", caret: 9 });
    expect(replaceBeforeCaret("go :smi!", 7, EMOJI_AT_CARET, "😄")).toEqual({ value: "go 😄!", caret: 5 });
    expect(replaceBeforeCaret("abc", 3, MENTION_AT_CARET, "@x ").value).toBe("abc@x ");
  });
});

describe("drafts", () => {
  it("restores the saved chat-format text", () => {
    const drafts = new Map([["c1", "**hi**"]]);
    expect(restoreDraft(drafts, "c1")).toEqual({ initialText: "**hi**", restored: true });
    expect(restoreDraft(drafts, "c2")).toEqual({ initialText: "", restored: false });
  });
  it("keeps a draft while there is text and drops it when empty", () => {
    const drafts = new Map<string, string>();
    storeDraft(drafts, "c1", "hello");
    expect(drafts.get("c1")).toBe("hello");
    storeDraft(drafts, "c1", "  ");
    expect(drafts.has("c1")).toBe(false);
  });
});
