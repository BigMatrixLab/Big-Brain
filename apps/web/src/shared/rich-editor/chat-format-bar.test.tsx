import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ChatFormatBar } from "./chat-format-bar";
import type { ChatEditorHandle, ChatFormat } from "./chat-editor-types";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root | null = null;
let host: HTMLDivElement | null = null;

afterEach(() => {
  act(() => root?.unmount());
  host?.remove();
  root = null;
  host = null;
});

function fakeHandle(active: ChatFormat[]) {
  const format = vi.fn();
  return { format, handle: { format, activeFormats: () => new Set(active) } as unknown as ChatEditorHandle };
}

function render(node: React.ReactElement) {
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  act(() => root!.render(node));
}

describe("ChatFormatBar", () => {
  it("is a labelled toolbar with ten named buttons", () => {
    render(<ChatFormatBar handle={fakeHandle([]).handle} version={0} />);
    expect(host!.querySelector('[role="toolbar"]')?.getAttribute("aria-label")).toBe("Formatting");
    const names = Array.from(host!.querySelectorAll("button")).map((b) => b.getAttribute("aria-label"));
    expect(names).toEqual(["Bold", "Italic", "Underline", "Strikethrough", "Inline code", "Code block", "Quote", "Bulleted list", "Numbered list", "Link"]);
  });

  it("shows active formats as pressed and re-reads them when version changes", () => {
    const active: ChatFormat[] = ["bold"];
    const { handle } = fakeHandle(active);
    render(<ChatFormatBar handle={handle} version={0} />);
    const pressed = () => Array.from(host!.querySelectorAll('button[aria-pressed="true"]')).map((b) => b.getAttribute("aria-label"));
    expect(pressed()).toEqual(["Bold"]);
    active.length = 0;
    active.push("italic", "link");
    // handle.activeFormats reads the array through a new Set on each call.
    const next = { ...handle, activeFormats: () => new Set(active) } as ChatEditorHandle;
    act(() => root!.render(<ChatFormatBar handle={next} version={1} />));
    expect(pressed()).toEqual(["Italic", "Link"]);
  });

  it("calls format with the command, keeps editor focus on mouse down, and has one tab stop", () => {
    const { handle, format } = fakeHandle([]);
    render(<ChatFormatBar handle={handle} version={0} />);
    const buttons = Array.from(host!.querySelectorAll("button"));
    const down = new MouseEvent("mousedown", { bubbles: true, cancelable: true });
    act(() => {
      buttons[0]!.dispatchEvent(down);
    });
    expect(down.defaultPrevented).toBe(true);
    act(() => buttons[4]!.click());
    expect(format).toHaveBeenCalledWith("code");
    expect(buttons.filter((b) => b.tabIndex === 0)).toHaveLength(1);
  });

  it("is disabled without a handle or when disabled", () => {
    render(<ChatFormatBar handle={null} version={0} />);
    expect(Array.from(host!.querySelectorAll("button")).every((b) => b.disabled)).toBe(true);
    act(() => root!.render(<ChatFormatBar handle={fakeHandle([]).handle} version={0} disabled />));
    expect(Array.from(host!.querySelectorAll("button")).every((b) => b.disabled)).toBe(true);
  });
});
