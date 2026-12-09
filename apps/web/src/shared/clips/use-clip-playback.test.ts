import { beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "@big-brain/api-client";

const play = vi.fn<(id: string) => Promise<{ videoUrl: string; posterUrl: string | null; durationMs: number }>>();
vi.mock("@/shared/api/client", () => ({ api: { clips: { play: (id: string) => play(id) } } }));

import { PLAYBACK_TTL_MS, forgetClipPlayback, isFresh, loadClipPlayback, peekClipPlayback } from "./use-clip-playback";

beforeEach(() => {
  forgetClipPlayback();
  play.mockReset();
  play.mockImplementation(async (id) => ({ videoUrl: `https://f.test/${id}/${play.mock.calls.length}.mp4`, posterUrl: null, durationMs: 4000 }));
});

describe("loadClipPlayback", () => {
  it("shares one request and caches the answer", async () => {
    const [a, b] = await Promise.all([loadClipPlayback("c1"), loadClipPlayback("c1")]);
    expect(a).toBe(b);
    await loadClipPlayback("c1");
    expect(play).toHaveBeenCalledTimes(1);
    expect(peekClipPlayback("c1")).toBe(a);
  });
  it("asks again after the signed link may have expired, and on force (Replay)", async () => {
    let t = 1000;
    await loadClipPlayback("c2", false, () => t);
    t += PLAYBACK_TTL_MS + 1;
    await loadClipPlayback("c2", false, () => t);
    expect(play).toHaveBeenCalledTimes(2);
    await loadClipPlayback("c2", true, () => t);
    expect(play).toHaveBeenCalledTimes(3);
    expect(isFresh({ at: 0 }, PLAYBACK_TTL_MS - 1)).toBe(true);
    expect(isFresh(undefined, 0)).toBe(false);
  });
  it("does not cache a removed clip or a failure", async () => {
    play.mockRejectedValueOnce(new ApiError("not_found", "gone", 404));
    await expect(loadClipPlayback("c3")).rejects.toMatchObject({ code: "not_found" });
    await expect(loadClipPlayback("c3")).resolves.toMatchObject({ durationMs: 4000 });
    expect(play).toHaveBeenCalledTimes(2);
  });
});
