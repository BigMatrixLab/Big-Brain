import { describe, expect, it } from "vitest";
import { clampPage, clampZoom, currentPageAt, pageWidthFor, stepZoom, zoomPercent } from "./pdf-math";

describe("pdf math", () => {
  it("clamps pages into range", () => {
    expect(clampPage(0, 5)).toBe(1);
    expect(clampPage(9, 5)).toBe(5);
    expect(clampPage(2.6, 5)).toBe(3);
    expect(clampPage(Number.NaN, 5)).toBe(1);
    expect(clampPage(3, 0)).toBe(1);
  });
  it("steps and clamps zoom", () => {
    expect(stepZoom(1, 1)).toBe(1.25);
    expect(stepZoom(0.5, -1)).toBe(0.5);
    expect(stepZoom(3, 1)).toBe(3);
    expect(clampZoom(9)).toBe(3);
  });
  it("sizes pages from the container", () => {
    expect(pageWidthFor(800, 16, 1)).toBe(768);
    expect(pageWidthFor(800, 16, 2)).toBe(1536);
    expect(pageWidthFor(100, 16, 0.5)).toBe(120);
    expect(zoomPercent(1.25)).toBe(125);
  });
  it("finds the page in view", () => {
    const tops = [0, 800, 1600];
    expect(currentPageAt(tops, 0, 600)).toBe(1);
    expect(currentPageAt(tops, 700, 600)).toBe(2);
    expect(currentPageAt(tops, 1500, 600)).toBe(3);
    expect(currentPageAt([], 0, 600)).toBe(1);
  });
});
