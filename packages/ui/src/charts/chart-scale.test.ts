import { describe, expect, it } from "vitest";
import { bands, fitLabel, labelInterval, linearScale, niceStep, niceTicks, pointPositions, segments } from "./chart-scale";

describe("niceStep", () => {
  it("rounds up to 1, 2, 2.5 or 5 times a power of ten", () => {
    expect(niceStep(72.5)).toBe(100);
    expect(niceStep(18)).toBe(20);
    expect(niceStep(2.2)).toBe(2.5);
    expect(niceStep(4)).toBe(5);
    expect(niceStep(1000)).toBe(1000);
    expect(niceStep(0)).toBe(1);
  });
});

describe("niceTicks", () => {
  it("starts at zero and covers the maximum", () => {
    expect(niceTicks(120, 290)).toEqual([0, 100, 200, 300]);
  });

  it("works in poisha without floating point drift", () => {
    expect(niceTicks(0, 29_000_000)).toEqual([0, 10_000_000, 20_000_000, 30_000_000]);
  });

  it("includes negative values", () => {
    expect(niceTicks(-40, 90)).toEqual([-50, 0, 50, 100]);
  });

  it("handles all zeros", () => {
    expect(niceTicks(0, 0)).toEqual([0, 1]);
  });
});

describe("linearScale", () => {
  it("maps the domain onto an inverted pixel range", () => {
    const y = linearScale([0, 300], [150, 20]);
    expect(y(0)).toBe(150);
    expect(y(300)).toBe(20);
    expect(y(150)).toBe(85);
  });

  it("maps a zero-width domain to the range start", () => {
    expect(linearScale([5, 5], [0, 10])(5)).toBe(0);
  });
});

describe("positions", () => {
  it("spaces points evenly inside the padding", () => {
    expect(pointPositions(3, 40, 540, 20)).toEqual([60, 290, 520]);
    expect(pointPositions(1, 0, 100)).toEqual([50]);
    expect(pointPositions(0, 0, 100)).toEqual([]);
  });

  it("splits bands evenly", () => {
    expect(bands(4, 20, 500).map((b) => b.center)).toEqual([80, 200, 320, 440]);
  });

  it("thins labels that would collide", () => {
    expect(labelInterval(12, 300, 30)).toBe(2);
    expect(labelInterval(6, 500, 30)).toBe(1);
  });
});

describe("fitLabel and segments", () => {
  it("cuts long labels with an ellipsis", () => {
    expect(fitLabel("Equipment", 20)).toBe("Equipment");
    expect(fitLabel("Equipment", 6)).toBe("Equip…");
  });

  it("breaks lines at missing values", () => {
    expect(segments([1, 2, null, 3, null, null, 4])).toEqual([[1, 2], [3], [4]]);
  });
});
