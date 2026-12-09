import type { Editor } from "@tiptap/core";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { ChatEditor, type ChatEditorHandle, type ChatEditorProps } from "./chat-editor";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root | null = null;
let host: HTMLDivElement | null = null;

beforeAll(() => {
  // happy-dom has no layout; ProseMirror asks for rectangles when it scrolls the caret into view.
  const empty = { x: 0, y: 0, width: 0, height: 0, top: 0, left: 0, right: 0, bottom: 0, toJSON: () => ({}) };
  Range.prototype.getBoundingClientRect = () => empty as DOMRect;
  Range.prototype.getClientRects = () => ({ length: 0, item: () => null, [Symbol.iterator]: function* () {} }) as unknown as DOMRectList;
});

afterEach(() => {
  act(() => root?.unmount());
  host?.remove();
  root = null;
  host = null;
});

async function mount(props: Partial<ChatEditorProps> = {}) {
  let handle: ChatEditorHandle | undefined;
  const fns = {
    onChange: vi.fn(),
    onSubmit: vi.fn(),
    onCancel: vi.fn(),
    onEditLast: vi.fn(),
    onMentionQuery: vi.fn(),
    onEmojiQuery: vi.fn(),
    onSuggestionKey: vi.fn(),
    onPasteFiles: vi.fn(() => false),
  };
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  const render = (next: Partial<ChatEditorProps>) =>
    act(() => {
      root!.render(<ChatEditor label="Message" {...fns} {...props} {...next} onReady={(h) => (handle = h)} />);
    });
  await render({});
  await act(async () => {
    await new Promise((r) => setTimeout(r, 20));
  });
  const surface = () => host!.querySelector<HTMLElement>(".ProseMirror")!;
  const editor = () => (surface() as unknown as { editor: Editor }).editor;
  return { h: () => handle!, fns, render, surface, editor };
}

function key(target: HTMLElement, init: KeyboardEventInit & { key: string }) {
  const event = new KeyboardEvent("keydown", { bubbles: true, cancelable: true, ...init });
  act(() => {
    target.dispatchEvent(event);
  });
  return event;
}

function paste(target: HTMLElement, data: { text?: string; html?: string; files?: File[] }) {
  const event = new Event("paste", { bubbles: true, cancelable: true });
  Object.defineProperty(event, "clipboardData", {
    value: {
      getData: (type: string) => (type === "text/plain" ? data.text ?? "" : type === "text/html" ? data.html ?? "" : ""),
      types: ["text/plain"],
      files: data.files ?? [],
      items: [],
    },
  });
  act(() => {
    target.dispatchEvent(event);
  });
  return event;
}

describe("ChatEditor basics", () => {
  it("is a labelled multiline textbox and does not call onChange on first load", async () => {
    const { surface, fns, h } = await mount({ initialText: "Hello **world**" });
    expect(surface().getAttribute("role")).toBe("textbox");
    expect(surface().getAttribute("aria-multiline")).toBe("true");
    expect(surface().getAttribute("aria-label")).toBe("Message");
    expect(surface().querySelector("strong")?.textContent).toBe("world");
    expect(fns.onChange).not.toHaveBeenCalled();
    expect(h().getText()).toBe("Hello **world**");
    expect(h().isEmpty()).toBe(false);
  });

  it("uses the message classes so typing looks like the sent message", async () => {
    const { surface } = await mount({ initialText: "> q\n- a\n```\nc\n```\nplain `x`" });
    expect(surface().querySelector("blockquote.bb-md__quote")).not.toBeNull();
    expect(surface().querySelector("ul.bb-md__list")).not.toBeNull();
    expect(surface().querySelector("pre.bb-md__pre")).not.toBeNull();
    expect(surface().querySelector("p.bb-md__p")).not.toBeNull();
    expect(surface().querySelector("code.bb-md__code")?.textContent).toBe("x");
  });

  it("calls onChange with chat text after changes, setText and clear included", async () => {
    const { h, fns } = await mount();
    act(() => h().insertText("hi"));
    expect(fns.onChange).toHaveBeenLastCalledWith("hi", false);
    act(() => h().setText("**a**"));
    expect(fns.onChange).toHaveBeenLastCalledWith("**a**", false);
    act(() => h().clear());
    expect(fns.onChange).toHaveBeenLastCalledWith("", true);
    expect(h().isEmpty()).toBe(true);
  });

  it("replaces the content on resetKey without calling onChange", async () => {
    const { h, fns, render } = await mount({ initialText: "first", resetKey: 1 });
    await render({ initialText: "second", resetKey: 1 });
    expect(h().getText()).toBe("first");
    await render({ initialText: "second", resetKey: 2 });
    expect(h().getText()).toBe("second");
    expect(fns.onChange).not.toHaveBeenCalled();
  });

  it("is not editable when disabled", async () => {
    const { surface } = await mount({ disabled: true });
    expect(surface().getAttribute("contenteditable")).toBe("false");
  });

  it("round-trips old messages through the editor schema", async () => {
    const samples = ["**a** and *b* and __c__ and ~~d~~ and `e`", "> q1\n> q2", "1. a\n2. b", "- x\n\n- y", "```ts\nlet a = 1;\n```", "see [guide](https://example.com/g) and https://example.com/x", "**`code in bold`**", "line1\nline2\n\nnext para", "আজ **মিটিং** @rahim"];
    for (const text of samples) {
      const { h } = await mount({ initialText: text });
      expect(h().getText(), text).toBe(text);
      act(() => root?.unmount());
      host?.remove();
    }
  });
});

describe("ChatEditor keys", () => {
  it("plain Enter submits and is prevented; Shift+Enter makes a hard break and does not submit", async () => {
    const { h, fns, surface } = await mount({ initialText: "a" });
    const shift = key(surface(), { key: "Enter", shiftKey: true });
    expect(fns.onSubmit).not.toHaveBeenCalled();
    expect(shift.defaultPrevented).toBe(true);
    act(() => h().insertText("b"));
    expect(h().getText()).toBe("a\nb");
    const enter = key(surface(), { key: "Enter" });
    expect(enter.defaultPrevented).toBe(true);
    expect(fns.onSubmit).toHaveBeenCalledTimes(1);
    expect(h().getText()).toBe("a\nb");
  });

  it("Shift+Enter starts a new paragraph written with one newline, and Markdown rules work on the new line", async () => {
    const { h, surface, editor } = await mount();
    act(() => h().insertText("line one"));
    key(surface(), { key: "Enter", shiftKey: true });
    act(() => h().insertText("line two"));
    expect(surface().querySelectorAll("p").length).toBe(2);
    expect(h().getText()).toBe("line one\nline two");
    act(() => h().clear());
    act(() => h().insertText("intro"));
    key(surface(), { key: "Enter", shiftKey: true });
    const view = editor().view;
    const typeAt = (t: string) => {
      const pos = view.state.selection.from;
      act(() => {
        if (!view.someProp("handleTextInput", (f) => f(view, pos, pos, t, () => view.state.tr.insertText(t, pos, pos)))) view.dispatch(view.state.tr.insertText(t, pos, pos));
      });
    };
    typeAt("-");
    typeAt(" ");
    expect(surface().querySelectorAll("ul li").length).toBe(1);
    act(() => h().insertText("x"));
    expect(h().getText()).toBe("intro\n- x");
  });

  it("a blank line between paragraphs survives; Shift+Enter twice keeps it", async () => {
    const { h, surface } = await mount({ initialText: "a\n\nb" });
    expect(h().getText()).toBe("a\n\nb");
    act(() => h().clear());
    act(() => h().insertText("a"));
    key(surface(), { key: "Enter", shiftKey: true });
    key(surface(), { key: "Enter", shiftKey: true });
    act(() => h().insertText("b"));
    expect(h().getText()).toBe("a\n\nb");
  });

  it("Ctrl+Enter and Alt+Enter do not submit", async () => {
    const { fns, surface } = await mount({ initialText: "a" });
    key(surface(), { key: "Enter", ctrlKey: true });
    key(surface(), { key: "Enter", altKey: true });
    expect(fns.onSubmit).not.toHaveBeenCalled();
  });

  it("does not submit while an IME is composing", async () => {
    const { fns, surface } = await mount({ initialText: "বাংলা" });
    key(surface(), { key: "Enter", isComposing: true });
    key(surface(), { key: "Enter", keyCode: 229 });
    expect(fns.onSubmit).not.toHaveBeenCalled();
  });

  it("Shift+Enter in a list adds an item, and Backspace in an empty item leaves the list", async () => {
    const { h, surface } = await mount({ initialText: "- a" });
    key(surface(), { key: "Enter", shiftKey: true });
    act(() => h().insertText("b"));
    expect(h().getText()).toBe("- a\n- b");
    key(surface(), { key: "Enter", shiftKey: true });
    expect(surface().querySelectorAll("li").length).toBe(3);
    key(surface(), { key: "Backspace" });
    expect(surface().querySelectorAll("li").length).toBe(2);
    expect(h().getText()).toBe("- a\n- b");
  });

  it("Shift+Enter in code adds a line, twice at the end leaves the block", async () => {
    const { h, surface, editor } = await mount({ initialText: "```\nx\n```" });
    editor().commands.focus("end");
    key(surface(), { key: "Enter", shiftKey: true });
    act(() => h().insertText("y"));
    expect(h().getText()).toBe("```\nx\ny\n```");
    key(surface(), { key: "Enter", shiftKey: true });
    key(surface(), { key: "Enter", shiftKey: true });
    expect(editor().isActive("codeBlock")).toBe(false);
  });

  it("Escape calls onCancel; ArrowUp calls onEditLast only when empty", async () => {
    const { h, fns, surface } = await mount();
    expect(key(surface(), { key: "Escape" }).defaultPrevented).toBe(true);
    expect(fns.onCancel).toHaveBeenCalledTimes(1);
    key(surface(), { key: "ArrowUp" });
    expect(fns.onEditLast).toHaveBeenCalledTimes(1);
    act(() => h().insertText("x"));
    key(surface(), { key: "ArrowUp" });
    expect(fns.onEditLast).toHaveBeenCalledTimes(1);
  });

  it("sends suggestion keys to onSuggestionKey while suggestionsOpen, and not Enter to onSubmit", async () => {
    const { fns, surface, render } = await mount({ initialText: "hi @sa" });
    key(surface(), { key: "ArrowDown" });
    expect(fns.onSuggestionKey).not.toHaveBeenCalled();
    await render({ suggestionsOpen: true });
    for (const k of ["ArrowUp", "ArrowDown", "Enter", "Tab", "Escape"] as const) {
      const event = key(surface(), { key: k });
      expect(event.defaultPrevented, k).toBe(true);
      expect(fns.onSuggestionKey).toHaveBeenLastCalledWith(k);
    }
    expect(fns.onSuggestionKey).toHaveBeenCalledTimes(5);
    expect(fns.onSubmit).not.toHaveBeenCalled();
    expect(fns.onCancel).not.toHaveBeenCalled();
    await render({ suggestionsOpen: false });
    key(surface(), { key: "Enter" });
    expect(fns.onSubmit).toHaveBeenCalledTimes(1);
  });

  it("types Markdown shortcuts into formatting (bold input rule)", async () => {
    const { h, editor } = await mount();
    act(() => h().insertText("**x*"));
    const view = editor().view;
    const pos = view.state.selection.from;
    act(() => {
      view.someProp("handleTextInput", (f) => f(view, pos, pos, "*", () => view.state.tr.insertText("*", pos, pos)));
    });
    expect(h().getText()).toBe("**x**");
    expect(editor().isActive("bold")).toBe(false);
    expect(editor().state.doc.textContent).toBe("x");
  });
});

describe("ChatEditor suggestions", () => {
  it("reports the @ and : queries at the caret only when they change", async () => {
    const { h, fns } = await mount();
    act(() => h().setText("hi @sa"));
    expect(fns.onMentionQuery).toHaveBeenLastCalledWith("sa");
    act(() => h().insertText("r"));
    expect(fns.onMentionQuery).toHaveBeenLastCalledWith("sar");
    const calls = fns.onMentionQuery.mock.calls.length;
    act(() => h().insertText(""));
    expect(fns.onMentionQuery.mock.calls.length).toBe(calls);
    act(() => h().insertText(" "));
    expect(fns.onMentionQuery).toHaveBeenLastCalledWith(null);
    act(() => h().setText("ok :smi"));
    expect(fns.onEmojiQuery).toHaveBeenLastCalledWith("smi");
    act(() => h().setText("time 10:30"));
    expect(fns.onEmojiQuery).toHaveBeenLastCalledWith(null);
    act(() => h().setText("mail a@b.com"));
    expect(fns.onMentionQuery).toHaveBeenLastCalledWith(null);
    act(() => h().setText("@"));
    expect(fns.onMentionQuery).toHaveBeenLastCalledWith("");
  });

  it("completeMention replaces the @query with @handle and a space", async () => {
    const { h } = await mount();
    act(() => h().setText("hi @sa"));
    act(() => h().completeMention("sara.ahmed"));
    expect(h().getText()).toBe("hi @sara.ahmed");
    act(() => h().insertText("ok"));
    expect(h().getText()).toBe("hi @sara.ahmed ok");
    act(() => h().setText("@ra and more"));
    act(() => h().completeMention("rahim"));
    expect(h().getText()).toContain("@rahim");
  });

  it("completeEmoji replaces the :query with the emoji", async () => {
    const { h } = await mount();
    act(() => h().setText("ok :smi"));
    act(() => h().completeEmoji("😄"));
    expect(h().getText()).toBe("ok 😄");
  });

  it("completeMention without an @query inserts the mention at the caret", async () => {
    const { h } = await mount();
    act(() => h().setText("hello"));
    act(() => h().completeMention("sara"));
    expect(h().getText()).toBe("hello@sara");
  });
});

describe("ChatEditor formatting", () => {
  it("toggles marks and blocks and reports activeFormats", async () => {
    const { h } = await mount();
    act(() => h().format("bold"));
    expect(h().activeFormats().has("bold")).toBe(true);
    act(() => h().insertText("b"));
    act(() => h().format("bold"));
    expect(h().activeFormats().has("bold")).toBe(false);
    act(() => h().format("underline"));
    act(() => h().insertText("u"));
    expect(h().getText()).toBe("**b**__u__");
    act(() => h().clear());
    act(() => h().format("bulletList"));
    expect(h().activeFormats().has("bulletList")).toBe(true);
    act(() => h().insertText("one"));
    expect(h().getText()).toBe("- one");
    act(() => h().format("bulletList"));
    act(() => h().format("orderedList"));
    expect(h().activeFormats().has("orderedList")).toBe(true);
    expect(h().getText()).toBe("1. one");
    act(() => h().format("orderedList"));
    act(() => h().format("quote"));
    expect(h().activeFormats().has("quote")).toBe(true);
    expect(h().getText()).toBe("> one");
    act(() => h().format("quote"));
    act(() => h().format("codeBlock"));
    expect(h().activeFormats().has("codeBlock")).toBe(true);
    expect(h().getText()).toBe("```\none\n```");
  });

  it("toggles inline code and strike", async () => {
    const { h } = await mount();
    act(() => h().format("code"));
    act(() => h().insertText("x"));
    act(() => h().format("code"));
    act(() => h().format("strike"));
    act(() => h().insertText("y"));
    expect(h().getText()).toBe("`x`~~y~~");
  });

  it("opens the link address field for 'link' and applies a link", async () => {
    const { h, surface } = await mount({ initialText: "see docs" });
    act(() => h().format("link"));
    const form = host!.querySelector<HTMLFormElement>('form[aria-label="Link"]');
    expect(form).not.toBeNull();
    const input = form!.querySelector<HTMLInputElement>("input")!;
    const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
    act(() => {
      set.call(input, "example.com");
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });
    act(() => {
      form!.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
    });
    expect(h().getText()).toBe("see docshttps://example.com");
    expect(surface().querySelector("a.bb-link")?.getAttribute("href")).toBe("https://example.com");
  });
});

describe("ChatEditor paste", () => {
  it("offers files to onPasteFiles first; handled files cancel the paste", async () => {
    const { h, fns, surface } = await mount();
    const file = new File(["x"], "a.png", { type: "image/png" });
    fns.onPasteFiles.mockReturnValueOnce(true);
    const handled = paste(surface(), { text: "ignored", files: [file] });
    expect(fns.onPasteFiles).toHaveBeenCalledWith([file]);
    expect(handled.defaultPrevented).toBe(true);
    expect(h().getText()).toBe("");
    // Not handled: the text is pasted as usual.
    paste(surface(), { text: "kept", files: [file] });
    expect(h().getText()).toBe("kept");
  });

  it("pastes plain text as plain text with newlines as hard breaks, never as markup", async () => {
    const { h } = await mount();
    const { surface } = { surface: () => host!.querySelector<HTMLElement>(".ProseMirror")! };
    paste(surface(), { text: "Plain 5 > 3 sentence\nsecond line" });
    expect(h().getText()).toBe("Plain 5 > 3 sentence\nsecond line");
    expect(surface().querySelectorAll("br.ProseMirror-trailingBreak, br").length).toBeGreaterThanOrEqual(1);
  });

  it("pastes Markdown as formatted content in the chat set, headings as bold, tables as plain rows", async () => {
    const { h, surface } = await mount();
    paste(surface(), { text: "## Plan\n\n- one\n- two\n\nSome **bold** text\n\n| a | b |\n|---|---|\n| 1 | 2 |" });
    expect(surface().querySelector("h2")).toBeNull();
    expect(surface().querySelectorAll("li").length).toBe(2);
    expect(h().getText()).toBe("**Plan**\n- one\n- two\nSome **bold** text\n\na | b\n1 | 2");
  });

  it("pastes HTML as chat formatting without raw HTML", async () => {
    const { h, surface } = await mount();
    paste(surface(), { text: "Heading Item", html: "<h3>Heading</h3><ul><li>Item</li></ul><p>x <em>y</em> <script>bad()</script></p>" });
    const text = h().getText();
    expect(text).toContain("**Heading**");
    expect(text).toContain("- Item");
    expect(text).not.toContain("<");
    expect(surface().querySelector("script")).toBeNull();
    expect(surface().querySelector("h3")).toBeNull();
  });

  it("pastes one formatted line inline, inside the current paragraph", async () => {
    const { h, surface } = await mount({ initialText: "ab" });
    paste(surface(), { text: "**x**" });
    expect(h().getText()).toBe("ab**x**");
    expect(surface().querySelectorAll("p").length).toBe(1);
  });

  it("a web address pasted over selected text makes a link", async () => {
    const { h, surface, editor } = await mount({ initialText: "docs" });
    editor().commands.selectAll();
    paste(surface(), { text: "https://example.com/d" });
    expect(h().getText()).toBe("[docs](https://example.com/d)");
  });

  it("leaves pasted text in a code block as plain text", async () => {
    const { h, surface } = await mount({ initialText: "```\n\n```" });
    expect(h().getText()).toBe("");
    const { editor } = { editor: () => (surface() as unknown as { editor: Editor }).editor };
    editor().commands.setCodeBlock();
    paste(surface(), { text: "**not bold**" });
    expect(h().getText()).toBe("```\n**not bold**\n```");
  });
});
