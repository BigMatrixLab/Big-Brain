import { describe, expect, it } from "vitest";
import { fileKind, withDownloadFlag } from "./file-kind";

describe("fileKind", () => {
  it("uses the content type when it is given", () => {
    expect(fileKind("x", "application/pdf")).toBe("pdf");
    expect(fileKind("x", "Image/PNG; charset=binary")).toBe("image");
    expect(fileKind("scan.pdf", "image/jpeg")).toBe("image");
    expect(fileKind("photo.png", "application/vnd.openxmlformats-officedocument.wordprocessingml.document")).toBe("other");
  });
  it("falls back to the extension when the type is missing or generic", () => {
    expect(fileKind("Plan.PDF")).toBe("pdf");
    expect(fileKind("a.jpeg", "")).toBe("image");
    expect(fileKind("a.webp", "application/octet-stream")).toBe("image");
    for (const ext of ["png", "jpg", "gif", "avif"]) expect(fileKind(`a.${ext}`)).toBe("image");
  });
  it("keeps SVG, HEIC and everything else download only", () => {
    expect(fileKind("logo.svg")).toBe("other");
    expect(fileKind("logo.svg", "image/svg+xml")).toBe("other");
    expect(fileKind("IMG_1.heic", "image/heic")).toBe("other");
    expect(fileKind("notes.docx")).toBe("other");
    expect(fileKind("README")).toBe("other");
  });
});

describe("withDownloadFlag", () => {
  it("appends dl=1 with ? or &", () => {
    expect(withDownloadFlag("https://x.test/api/v1/files/f/blob?exp=1&sig=a")).toBe("https://x.test/api/v1/files/f/blob?exp=1&sig=a&dl=1");
    expect(withDownloadFlag("https://x.test/f")).toBe("https://x.test/f?dl=1");
    expect(withDownloadFlag("/api/v1/files/f/blob?exp=1")).toBe("/api/v1/files/f/blob?exp=1&dl=1");
  });
  it("is idempotent and keeps blob: URLs and fragments", () => {
    expect(withDownloadFlag("https://x.test/f?dl=1")).toBe("https://x.test/f?dl=1");
    expect(withDownloadFlag("blob:http://localhost/abc")).toBe("blob:http://localhost/abc");
    expect(withDownloadFlag("https://x.test/f#p")).toBe("https://x.test/f?dl=1#p");
  });
});
