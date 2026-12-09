import { describe, expect, it } from "vitest";
import { isPreviewableImage, readImageSize } from "./read-image-size";

describe("isPreviewableImage", () => {
  it("accepts PNG, JPEG, GIF and WebP by mime type", () => {
    for (const t of ["image/png", "image/jpeg", "image/gif", "image/webp", "IMAGE/PNG"]) expect(isPreviewableImage(t, "x")).toBe(true);
  });
  it("falls back to the extension when the type is empty or generic", () => {
    expect(isPreviewableImage("", "photo.JPG")).toBe(true);
    expect(isPreviewableImage("application/octet-stream", "a.webp")).toBe(true);
    expect(isPreviewableImage("", "notes.pdf")).toBe(false);
  });
  it("rejects SVG and HEIC", () => {
    expect(isPreviewableImage("image/svg+xml", "a.svg")).toBe(false);
    expect(isPreviewableImage("", "a.svg")).toBe(false);
    expect(isPreviewableImage("image/heic", "a.heic")).toBe(false);
    expect(isPreviewableImage("image/heif", "a.png")).toBe(false);
  });
});

describe("readImageSize", () => {
  it("returns null for a non-image without throwing", async () => {
    await expect(readImageSize(new File(["x"], "a.pdf", { type: "application/pdf" }))).resolves.toBeNull();
  });
  it("returns null when decoding is impossible", async () => {
    await expect(readImageSize(new File(["not an image"], "a.png", { type: "image/png" }))).resolves.toBeNull();
  });
});
