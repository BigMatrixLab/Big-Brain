// @vitest-environment happy-dom
import { Editor } from "@tiptap/core";
import { describe, expect, it } from "vitest";
import { CORPUS } from "./round-trip.corpus";
import { createExtensions } from "./extensions";
import { toMarkdown } from "./markdown-bridge";

function through(markdown: string): string {
  const editor = new Editor({ extensions: createExtensions({ mode: "note" }), content: markdown, contentType: "markdown" });
  const out = toMarkdown(editor);
  editor.destroy();
  return out;
}

describe("Markdown round trip", () => {
  it("has at least 40 samples", () => {
    expect(CORPUS.length).toBeGreaterThanOrEqual(40);
  });

  describe.each(CORPUS.map(([name, input, normalised]) => [name, input, normalised ?? input] as const))("%s", (_name, input, expected) => {
    it("comes out as the input or its documented normalised form", () => {
      expect(through(input)).toBe(expected);
    });
    it("is stable: a second pass changes nothing", () => {
      expect(through(expected)).toBe(expected);
    });
  });

  it("writes an empty document as an empty string", () => {
    expect(through("")).toBe("");
    expect(through("\n\n")).toBe("");
    expect(through("   ")).toBe("");
  });
});
