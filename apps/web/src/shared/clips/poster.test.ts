import { describe, expect, it } from "vitest";
import { fitPosterSize, posterTimeSeconds, reducePoster, type RenderPoster } from "./poster";

const blob = (size: number) => ({ size }) as unknown as Blob;

describe("poster size", () => {
  it("keeps the shape, at most 640 wide, never enlarged, even numbers", () => {
    expect(fitPosterSize(1920, 1080)).toEqual({ width: 640, height: 360 });
    expect(fitPosterSize(320, 180)).toEqual({ width: 320, height: 180 });
    expect(fitPosterSize(1080, 1920)).toEqual({ width: 640, height: 1138 });
    expect(fitPosterSize(0, 0)).toEqual({ width: 16, height: 10 });
  });
  it("takes the frame at 0.5 s, or the middle of a very short clip", () => {
    expect(posterTimeSeconds(4)).toBe(0.5);
    expect(posterTimeSeconds(0.6)).toBe(0.3);
    expect(posterTimeSeconds(Number.NaN)).toBe(0);
  });
});

describe("reducePoster", () => {
  it("returns the first picture that fits", async () => {
    const calls: Array<[number, number, number]> = [];
    const render: RenderPoster = async (w, h, q) => (calls.push([w, h, q]), blob(100_000));
    expect((await reducePoster(render, 1920, 1080))?.size).toBe(100_000);
    expect(calls).toEqual([[640, 360, 0.82]]);
  });
  it("lowers the quality before the size", async () => {
    const render: RenderPoster = async (_w, _h, q) => blob(q > 0.6 ? 400_000 : 200_000);
    const out = await reducePoster(render, 1920, 1080, 300_000);
    expect(out?.size).toBe(200_000);
  });
  it("shrinks the picture when quality alone is not enough", async () => {
    const widths: number[] = [];
    const render: RenderPoster = async (w) => (widths.push(w), blob(w > 400 ? 500_000 : 100_000));
    const out = await reducePoster(render, 1920, 1080, 300_000);
    expect(out?.size).toBe(100_000);
    expect(Math.min(...widths)).toBeLessThanOrEqual(400);
    expect(widths[0]).toBe(640);
  });
  it("gives up with null when nothing fits, and treats a failed render as too big", async () => {
    expect(await reducePoster(async () => blob(999_999), 640, 360)).toBeNull();
    expect(await reducePoster(async () => null, 640, 360)).toBeNull();
  });
});
