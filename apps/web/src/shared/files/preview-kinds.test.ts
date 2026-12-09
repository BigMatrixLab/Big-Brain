import { describe, expect, it } from "vitest";
import { canPreview, PREVIEW_LIMIT, previewKind } from "./preview-kinds";

describe("previewKind", () => {
  it("knows the four image types and PDF", () => {
    expect(previewKind("image/png", "a.png")).toBe("image");
    expect(previewKind("image/jpeg", "a.jpg")).toBe("image");
    expect(previewKind("image/gif", "a.gif")).toBe("image");
    expect(previewKind("image/webp", "a.webp")).toBe("image");
    expect(previewKind("application/pdf", "a")).toBe("pdf");
  });
  it("refuses SVG, HEIC and other types", () => {
    expect(previewKind("image/svg+xml", "a.svg")).toBeNull();
    expect(previewKind("image/heic", "a.heic")).toBeNull();
    expect(previewKind("application/zip", "a.zip")).toBeNull();
  });
  it("falls back to the extension only for an empty or generic type", () => {
    expect(previewKind("", "Report.PDF")).toBe("pdf");
    expect(previewKind("application/octet-stream", "p.png")).toBe("image");
    expect(previewKind("application/zip", "a.pdf")).toBeNull();
    expect(previewKind("", "a.svg")).toBeNull();
  });
});

describe("canPreview", () => {
  it("applies the size limit", () => {
    expect(canPreview("pdf", PREVIEW_LIMIT)).toBe(true);
    expect(canPreview("pdf", PREVIEW_LIMIT + 1)).toBe(false);
    expect(canPreview(null, 1)).toBe(false);
  });
});
