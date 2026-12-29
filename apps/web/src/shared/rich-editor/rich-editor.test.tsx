import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { RichEditor, type RichEditorApi, type RichEditorProps } from "./rich-editor";

// React needs this flag to run effects inside act() in a test.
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

async function mount(props: Partial<RichEditorProps> = {}) {
  let api: RichEditorApi | undefined;
  const onChange = vi.fn();
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  const render = (next: Partial<RichEditorProps>) =>
    act(() => {
      root!.render(<RichEditor initialMarkdown="" label="Note text" onChange={onChange} onReady={(a) => (api = a)} {...props} {...next} />);
    });
  await render({});
  await act(async () => {
    await new Promise((r) => setTimeout(r, 20));
  });
  return { api: () => api!, onChange, render, surface: () => host!.querySelector<HTMLElement>(".ProseMirror")! };
}

function paste(target: HTMLElement, data: { text: string; html?: string }) {
  const event = new Event("paste", { bubbles: true, cancelable: true });
  Object.defineProperty(event, "clipboardData", {
    value: { getData: (type: string) => (type === "text/plain" ? data.text : type === "text/html" ? data.html ?? "" : ""), types: ["text/plain"], files: [], items: [] },
  });
  act(() => {
    target.dispatchEvent(event);
  });
}

describe("RichEditor", () => {
  it("renders a labelled toolbar and an editing area with a name", async () => {
    const { surface } = await mount({ initialMarkdown: "Hello **world**" });
    expect(host!.querySelector('[role="toolbar"][aria-label="Formatting"]')).not.toBeNull();
    expect(surface().getAttribute("role")).toBe("textbox");
    expect(surface().getAttribute("aria-label")).toBe("Note text");
    expect(surface().querySelector("strong")?.textContent).toBe("world");
  });

  it("does not call onChange on the first load, and getMarkdown returns the start text", async () => {
    const { api, onChange } = await mount({ initialMarkdown: "# Title\n\n- a\n- b" });
    expect(onChange).not.toHaveBeenCalled();
    expect(api().getMarkdown()).toBe("# Title\n\n- a\n- b");
  });

  it("setMarkdown replaces the content without calling onChange", async () => {
    const { api, onChange } = await mount({ initialMarkdown: "old" });
    act(() => api().setMarkdown("new **text**"));
    expect(api().getMarkdown()).toBe("new **text**");
    expect(onChange).not.toHaveBeenCalled();
  });

  it("replaces the content when resetKey changes, and only then", async () => {
    const { api, render } = await mount({ initialMarkdown: "first", resetKey: 1 });
    await render({ initialMarkdown: "second", resetKey: 1 });
    expect(api().getMarkdown()).toBe("first");
    await render({ initialMarkdown: "second", resetKey: 2 });
    expect(api().getMarkdown()).toBe("second");
  });

  it("pastes Markdown text as formatted content", async () => {
    const { api, onChange, surface } = await mount();
    paste(surface(), { text: "## Plan\n\n- one\n- two\n\nSome **bold** text" });
    expect(surface().querySelector("h2")?.textContent).toBe("Plan");
    expect(surface().querySelectorAll("li").length).toBe(2);
    expect(api().getMarkdown()).toBe("## Plan\n\n- one\n- two\n\nSome **bold** text");
    expect(onChange).toHaveBeenCalled();
  });

  it("pastes HTML from the web as formatted content, without raw HTML", async () => {
    const { api, surface } = await mount();
    paste(surface(), { text: "Heading Item", html: "<h3>Heading</h3><ul><li>Item</li></ul><p>x <em>y</em> <script>bad()</script></p>" });
    expect(surface().querySelector("h3")?.textContent).toBe("Heading");
    expect(api().getMarkdown()).toContain("### Heading");
    expect(api().getMarkdown()).toContain("- Item");
    expect(api().getMarkdown()).not.toContain("<");
  });

  it("pastes plain prose as plain text", async () => {
    const { api, surface } = await mount();
    paste(surface(), { text: "Plain 5 > 3 sentence." });
    expect(api().getMarkdown()).toBe("Plain 5 > 3 sentence.");
  });

  it("view source shows the Markdown and keeps both views in sync", async () => {
    const { api, onChange } = await mount({ initialMarkdown: "Hello" });
    const toggle = () => Array.from(host!.querySelectorAll("button")).find((b) => b.textContent?.includes("View source"))!;
    act(() => toggle().click());
    const area = host!.querySelector<HTMLTextAreaElement>("textarea")!;
    expect(area.value).toBe("Hello");
    expect(toggle().getAttribute("aria-pressed")).toBe("true");
    const set = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!;
    act(() => {
      set.call(area, "# Typed in source");
      area.dispatchEvent(new Event("input", { bubbles: true }));
    });
    expect(onChange).toHaveBeenLastCalledWith("# Typed in source");
    expect(api().getMarkdown()).toBe("# Typed in source");
    act(() => toggle().click());
    expect(host!.querySelector(".ProseMirror h1")?.textContent).toBe("Typed in source");
  });

  it("read only shows no toolbar and is not editable", async () => {
    const { surface } = await mount({ initialMarkdown: "text", readOnly: true });
    expect(host!.querySelector('[role="toolbar"]')).toBeNull();
    expect(surface().getAttribute("contenteditable")).toBe("false");
  });

  describe("pictures", () => {
    const png = (name = "Login [v2].png") => new File(["x"], name, { type: "image/png" });
    const settle = (api: RichEditorApi) => act(async () => void (await api.settled()));

    it("has no Add image button unless the caller stores pictures", async () => {
      await mount();
      expect(host!.querySelector('[aria-label="Add image"]')).toBeNull();
    });

    it("puts uploaded pictures in the text in order, and keeps them through a reload", async () => {
      let n = 0;
      const { api, onChange } = await mount({ initialMarkdown: "Before", uploadImage: async () => `fil_${++n}` });
      expect(host!.querySelector('[aria-label="Add image"]')).not.toBeNull();
      act(() => api().addImages([png(), png("b.png")]));
      await settle(api());
      const md = api().getMarkdown();
      expect(md.indexOf("![Login v2](bb-file:fil_1)")).toBeGreaterThanOrEqual(0);
      expect(md.indexOf("![b](bb-file:fil_2)")).toBeGreaterThan(md.indexOf("fil_1"));
      expect(onChange).toHaveBeenLastCalledWith(md);
      act(() => api().setMarkdown(md));
      expect(api().getMarkdown()).toBe(md);
      expect(host!.querySelectorAll(".ProseMirror img[alt]").length).toBeGreaterThanOrEqual(2);
    });

    it("says why a picture was not added and leaves the text alone", async () => {
      const upload = vi.fn(async () => Promise.reject(new Error("You are offline.")));
      const { api } = await mount({ initialMarkdown: "Text", uploadImage: upload });
      act(() => api().addImages([new File(["x"], "a.svg", { type: "image/svg+xml" })]));
      expect(host!.querySelector('[role="alert"]')?.textContent).toContain("Use a PNG, JPG, WebP or GIF image.");
      expect(upload).not.toHaveBeenCalled();
      act(() => api().addImages([png("a.png")]));
      await settle(api());
      expect(host!.querySelector('[role="alert"]')?.textContent).toBe("a.png was not added. You are offline.");
      expect(api().getMarkdown()).toBe("Text");
    });

    it("puts a picture under the sentence it was added in, and the text goes on after it", async () => {
      const { api } = await mount({ initialMarkdown: "One line\n\nLast", uploadImage: async () => "fil_1" });
      act(() => api().addImages([png("a.png"), png("b.png")])); // The caret is in the first line.
      await settle(api());
      expect(api().getMarkdown()).toBe("One line\n\n![a](bb-file:fil_1)\n\n![b](bb-file:fil_1)\n\nLast");
    });

    it("puts a picture under a code block, not in it", async () => {
      const { api } = await mount({ initialMarkdown: "```\ncode\n```", autoFocus: true, uploadImage: async () => "fil_1" });
      act(() => api().focus());
      act(() => api().addImages([png("a.png")]));
      await settle(api());
      expect(api().getMarkdown()).toBe("```\ncode\n```\n\n![a](bb-file:fil_1)");
    });
  });
});
