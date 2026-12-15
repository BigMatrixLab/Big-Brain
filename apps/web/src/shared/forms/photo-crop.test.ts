import { describe, expect, it } from "vitest";
import { cropRect, dragView, startView, zoomView } from "./photo-crop";

describe("photo crop", () => {
  it("starts with the short side, centred", () => {
    expect(cropRect(1000, 600, startView(1000, 600))).toEqual({ sx: 200, sy: 0, size: 600 });
    expect(cropRect(600, 1000, startView(600, 1000))).toEqual({ sx: 0, sy: 200, size: 600 });
  });

  it("zooms in about the centre and never leaves the photo", () => {
    const view = zoomView(1000, 600, startView(1000, 600), 2);
    expect(cropRect(1000, 600, view)).toEqual({ sx: 350, sy: 150, size: 300 });
    expect(zoomView(1000, 600, view, 99).zoom).toBe(4);
    expect(zoomView(1000, 600, view, 0.2).zoom).toBe(1);
  });

  it("drags the photo with the finger and stops at the edges", () => {
    // A tall photo: pulling the photo up shows lower parts (where a face may sit).
    const start = startView(600, 1000);
    const lower = dragView(600, 1000, start, 0, -100, 300);
    expect(cropRect(600, 1000, lower).sy).toBe(400);
    const edge = dragView(600, 1000, start, 0, -9999, 300);
    expect(cropRect(600, 1000, edge).sy).toBe(400);
    expect(cropRect(600, 1000, dragView(600, 1000, start, 0, 9999, 300)).sy).toBe(0);
    // Nothing to move sideways when the square is as wide as the photo.
    expect(cropRect(600, 1000, dragView(600, 1000, start, 80, 0, 300)).sx).toBe(0);
  });
});
