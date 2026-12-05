import { describe, expect, it } from "vitest";
import { extensionOf, libraryPath, otherPath, safeSegment } from "./manifest-path";

describe("safeSegment", () => {
  it("replaces characters that are illegal on Windows, macOS or Linux", () => {
    expect(safeSegment('a/b\\c:d*e?f"g<h>i|j\u0001k')).toBe("a-b-c-d-e-f-g-h-i-j-k");
  });
  it("trims trailing dots and spaces and never returns an empty name", () => {
    expect(safeSegment("report. . ")).toBe("report");
    expect(safeSegment("..")).toBe("untitled");
    expect(safeSegment("   ")).toBe("untitled");
  });
  it("avoids Windows device names", () => {
    expect(safeSegment("CON")).toBe("CON_");
    expect(safeSegment("nul.txt")).toBe("nul_.txt");
    expect(safeSegment("COM1")).toBe("COM1_");
    expect(safeSegment("console")).toBe("console");
  });
  it("cuts long names to 120 characters and keeps the extension", () => {
    const out = safeSegment(`${"x".repeat(300)}.pdf`);
    expect(out).toHaveLength(120);
    expect(out.endsWith(".pdf")).toBe(true);
  });
});

describe("paths", () => {
  it("reads the extension from the stored name", () => {
    expect(extensionOf("Scan.PDF")).toBe("pdf");
    expect(extensionOf("noext")).toBe("");
    expect(extensionOf(".hidden")).toBe("");
    expect(extensionOf("trailing.")).toBe("");
  });
  it("builds library paths", () => {
    expect(libraryPath({ entity: "Lab", category: "MoU", title: "A/B: deal", version: 2, filename: "x.PDF" })).toBe("Library/Lab/MoU/A-B- deal (v2).pdf");
    expect(libraryPath({ entity: "Both", category: "NDA", title: "Pact", version: 1, filename: "x", disambiguate: "abc123" })).toBe("Library/Both/NDA/Pact (v1) [abc123]");
  });
  it("keeps the version and suffix when a long title is cut", () => {
    const out = libraryPath({ entity: "Both", category: "NDA", title: "T".repeat(300), version: 3, filename: "x.pdf", disambiguate: "abc123" });
    expect(out.split("/")[3]).toHaveLength(120);
    expect(out.endsWith(" (v3) [abc123].pdf")).toBe(true);
  });
  it("uses the Dhaka month for other files", () => {
    expect(otherPath({ ownerModule: "card", id: "fil_1", filename: "a.png", createdAt: Date.parse("2026-11-30T19:00:00Z") })).toBe("Projects/2026-12/fil_1-a.png");
    expect(otherPath({ ownerModule: "mystery", id: "fil_1", filename: "a.png", createdAt: Date.parse("2026-11-30T17:00:00Z") })).toBe("mystery/2026-11/fil_1-a.png");
  });
});
