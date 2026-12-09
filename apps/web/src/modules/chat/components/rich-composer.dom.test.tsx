import { act, createRef } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { RichComposer, type RichComposerHandle } from "./rich-composer";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

// A fake editor: a textarea that follows the ChatEditor contract (onChange, onSubmit, onReady, handle).
vi.mock("@/shared/rich-editor/chat-editor.lazy", async () => {
  const React = await import("react");
  return {
    LazyChatEditor: (props: {
      label: string;
      placeholder?: string;
      initialText?: string;
      disabled?: boolean;
      onChange(text: string, empty: boolean): void;
      onSubmit(): void;
      onReady?(h: unknown): void;
    }) => {
      const area = React.useRef<HTMLTextAreaElement>(null);
      React.useEffect(() => {
        const el = area.current!;
        props.onReady?.({
          focus: () => el.focus(),
          insertText: (t: string) => {
            el.value += t;
            props.onChange(el.value, el.value === "");
          },
          completeMention: () => {},
          completeEmoji: () => {},
          getText: () => el.value,
          setText: (t: string) => {
            el.value = t;
          },
          clear: () => {
            el.value = "";
            props.onChange("", true);
          },
          isEmpty: () => el.value === "",
          format: () => {},
          activeFormats: () => new Set<string>(),
        });
        // eslint-disable-next-line react-hooks/exhaustive-deps
      }, []);
      return React.createElement("textarea", {
        ref: area,
        "aria-label": props.label,
        placeholder: props.placeholder,
        disabled: props.disabled,
        defaultValue: props.initialText,
        onChange: (e: { target: HTMLTextAreaElement }) => props.onChange(e.target.value, e.target.value === ""),
        onKeyDown: (e: { key: string; shiftKey: boolean; preventDefault(): void }) => {
          if (e.key === "Enter" && !e.shiftKey) {
            e.preventDefault();
            props.onSubmit();
          }
        },
      });
    },
  };
});
vi.mock("@/shared/rich-editor/chat-format-bar", () => ({ ChatFormatBar: () => null }));
vi.mock("../lib/editor-module", () => ({ isChatEditorLoaded: () => true, loadChatEditor: () => Promise.resolve() }));

let root: Root | null = null;
let host: HTMLDivElement | null = null;

beforeAll(() => {
  window.matchMedia = ((q: string) => ({ matches: true, media: q, addEventListener() {}, removeEventListener() {} })) as unknown as typeof window.matchMedia;
});
afterEach(() => {
  act(() => root?.unmount());
  host?.remove();
  root = null;
  host = null;
});

function mount(props: Partial<Parameters<typeof RichComposer>[0]> = {}, ref?: React.Ref<RichComposerHandle>) {
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  act(() => root!.render(<RichComposer ref={ref} label="Message #lab" onSend={() => {}} {...props} />));
  return host;
}

const area = () => host!.querySelector("textarea[aria-label='Message #lab']") as HTMLTextAreaElement;
const sendButton = () => host!.querySelector("button.bb-composer__send") as HTMLButtonElement;

async function type(text: string) {
  await act(async () => {
    const el = area();
    const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!;
    setter.call(el, text);
    el.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

describe("RichComposer", () => {
  it("keeps Send disabled until there is text", async () => {
    mount();
    expect(sendButton().disabled).toBe(true);
    await type("hello");
    expect(sendButton().disabled).toBe(false);
  });

  it("sends trimmed text and clears the box", async () => {
    const onSend = vi.fn();
    mount({ onSend });
    await type(" hello ");
    await act(async () => sendButton().click());
    expect(onSend).toHaveBeenCalledWith("hello", []);
    expect(area().value).toBe("");
  });

  it("keeps the text and shows the error when the send is rejected", async () => {
    mount({ onSend: () => Promise.reject(new Error("Message not sent. Check your connection.")) });
    await type("hello");
    await act(async () => sendButton().click());
    expect(area().value).toBe("hello");
    expect(host!.querySelector("[role='alert']")?.textContent).toContain("Message not sent");
  });

  it("clears the error once the person types again", async () => {
    mount({ onSend: () => Promise.reject(new Error("Nope")) });
    await type("a");
    await act(async () => sendButton().click());
    await type("ab");
    expect(host!.querySelector("[role='alert']")).toBeNull();
  });

  it("blocks send while a file uploads, and allows a ready file with no text", async () => {
    mount({ attachments: [{ id: "f", name: "a.pdf", status: "uploading" }] });
    await type("hello");
    expect(sendButton().disabled).toBe(true);
    act(() => root!.render(<RichComposer label="Message #lab" onSend={() => {}} attachments={[{ id: "f", name: "a.pdf", status: "ready" }]} />));
    expect(sendButton().disabled).toBe(false);
  });

  it("shows the disabled reason as the placeholder and cannot send", () => {
    mount({ disabled: true, disabledReason: "Only admins can post in #announcements" });
    expect(area().placeholder).toBe("Only admins can post in #announcements");
    expect(area().disabled).toBe(true);
    expect(sendButton().disabled).toBe(true);
  });

  it("starts with a restored draft and says so in the bar", () => {
    mount({ initialText: "**draft**", draftHint: "Draft restored" });
    expect(area().value).toBe("**draft**");
    expect(sendButton().disabled).toBe(false);
    expect(host!.textContent).toContain("Draft restored");
  });

  it("offers the picker handle and the file, mention and emoji buttons", async () => {
    const ref = createRef<RichComposerHandle>();
    mount({ onAttachFiles: () => {}, onMentionQuery: () => {}, onEmoji: () => {} }, ref);
    const names = Array.from(host!.querySelectorAll("button")).map((b) => b.getAttribute("aria-label"));
    expect(names).toEqual(expect.arrayContaining(["Attach file", "Emoji", "Send"]));
    expect(names).not.toContain("Mention someone");
    await act(async () => ref.current!.insertText("🙂"));
    expect(area().value).toBe("🙂");
  });
});
