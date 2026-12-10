import { describe, expect, it } from "vitest";
import { GIF_HOST } from "@big-brain/validation";
import { toGifResult } from "./gifs";

describe("toGifResult", () => {
  it("keeps the sent and preview pictures and the size", () => {
    const gif = toGifResult({
      id: "a1",
      title: "  Happy dance ",
      images: {
        downsized_medium: { url: "https://media2.giphy.com/media/a1/giphy.gif", width: "480", height: "270" },
        fixed_width_small: { url: "https://media2.giphy.com/media/a1/100w.gif", width: "100", height: "56" },
      },
    });
    expect(gif).toEqual({ id: "a1", title: "Happy dance", url: "https://media2.giphy.com/media/a1/giphy.gif", previewUrl: "https://media2.giphy.com/media/a1/100w.gif", width: 480, height: 270 });
  });

  it("skips results with no pictures", () => {
    expect(toGifResult({ id: "x", images: {} })).toBeNull();
  });
});

describe("GIF_HOST", () => {
  it("accepts the library's hosts only", () => {
    expect(GIF_HOST.test("https://media3.giphy.com/media/a/giphy.gif")).toBe(true);
    expect(GIF_HOST.test("https://i.giphy.com/a.gif")).toBe(true);
    expect(GIF_HOST.test("https://evil.example.com/media.giphy.com/a.gif")).toBe(false);
    expect(GIF_HOST.test("http://media.giphy.com/a.gif")).toBe(false);
  });
});
