import { describe, expect, it } from "vitest";
import { forwardText } from "./forward-text";

describe("forwardText", () => {
  it("names the author and quotes every line", () => {
    const text = forwardText({ text: "line one\nline two", author: { name: "Farhan Mahmud" } } as Parameters<typeof forwardText>[0]);
    expect(text).toBe("Forwarded from Farhan Mahmud:\n> line one\n> line two");
  });

  it("copes with a message that has no author", () => {
    expect(forwardText({ text: "hi", author: null })).toBe("Forwarded from someone:\n> hi");
  });
});
