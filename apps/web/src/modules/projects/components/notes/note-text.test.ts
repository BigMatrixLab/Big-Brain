import { describe, expect, it } from "vitest";
import { previewWithoutTitle, withoutLeadingTitle } from "./note-text";

describe("withoutLeadingTitle", () => {
  it("drops a first heading that repeats the title", () => {
    expect(withoutLeadingTitle("# Sprint plan\n\nGoals here", "Sprint plan")).toBe("Goals here");
    expect(withoutLeadingTitle("\n# sprint PLAN\r\n\r\nText", "Sprint plan")).toBe("Text");
  });
  it("keeps a heading that differs from the title", () => {
    expect(withoutLeadingTitle("# Other\n\nText", "Sprint plan")).toBe("# Other\n\nText");
  });
  it("keeps notes that do not start with a heading, and deeper headings", () => {
    expect(withoutLeadingTitle("Text\n# Sprint plan", "Sprint plan")).toBe("Text\n# Sprint plan");
    expect(withoutLeadingTitle("## Sprint plan\nx", "Sprint plan")).toBe("## Sprint plan\nx");
  });
});

describe("previewWithoutTitle", () => {
  it("removes the title from the start of the preview", () => {
    expect(previewWithoutTitle("Sprint plan Goals for the sprint", "Sprint plan")).toBe("Goals for the sprint");
  });
  it("leaves other previews alone", () => {
    expect(previewWithoutTitle("Use the shared account", "Staging login")).toBe("Use the shared account");
  });
});
