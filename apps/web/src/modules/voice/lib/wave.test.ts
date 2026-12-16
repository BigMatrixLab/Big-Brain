import { describe, expect, it } from "vitest";
import { barScale, levelStrength, WAVE_BARS } from "./wave";

describe("levelStrength", () => {
  it("maps 0 to 100 onto 0 to 1 and clamps", () => {
    expect(levelStrength(0)).toBe(0);
    expect(levelStrength(25)).toBe(0.5);
    expect(levelStrength(80)).toBe(1);
    expect(levelStrength(-5)).toBe(0);
  });
});

describe("barScale", () => {
  it("is a small flat wave at silence", () => {
    for (let i = 0; i < WAVE_BARS; i++) expect(barScale(0, 1234, i)).toBe(0.2);
  });

  it("grows with the voice and stays between 0.2 and 1", () => {
    for (let i = 0; i < WAVE_BARS; i++) {
      const quiet = barScale(0.2, 500, i);
      const loud = barScale(1, 500, i);
      expect(loud).toBeGreaterThanOrEqual(quiet);
      expect(loud).toBeLessThanOrEqual(1);
      expect(quiet).toBeGreaterThanOrEqual(0.2);
    }
  });

  it("moves over time and between bars", () => {
    expect(barScale(1, 0, 0)).not.toBe(barScale(1, 300, 0));
    expect(barScale(1, 0, 0)).not.toBe(barScale(1, 0, 2));
  });
});
