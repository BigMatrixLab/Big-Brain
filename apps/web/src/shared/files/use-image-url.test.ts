import { beforeEach, describe, expect, it, vi } from "vitest";

const url = vi.fn<(id: string) => Promise<string>>();
vi.mock("@/shared/api/client", () => ({ api: { files: { url: (id: string) => url(id) } } }));

import { clearImageUrlCache, IMAGE_URL_TTL_MS, loadImageUrl } from "./use-image-url";

beforeEach(() => {
  clearImageUrlCache();
  url.mockReset();
  url.mockImplementation(async (id) => `https://f.test/${id}?n=${url.mock.calls.length}`);
});

describe("loadImageUrl", () => {
  it("de-duplicates in-flight requests and caches the result", async () => {
    const [a, b] = await Promise.all([loadImageUrl("f1"), loadImageUrl("f1")]);
    expect(a).toBe(b);
    await loadImageUrl("f1");
    expect(url).toHaveBeenCalledTimes(1);
  });
  it("refetches once the link is near expiry", async () => {
    let t = 1000;
    await loadImageUrl("f2", false, () => t);
    t += IMAGE_URL_TTL_MS - 1;
    await loadImageUrl("f2", false, () => t);
    expect(url).toHaveBeenCalledTimes(1);
    t += 2;
    await loadImageUrl("f2", false, () => t);
    expect(url).toHaveBeenCalledTimes(2);
  });
  it("does not cache failures, so retry works", async () => {
    url.mockRejectedValueOnce(new Error("offline"));
    await expect(loadImageUrl("f3")).rejects.toThrow("offline");
    await expect(loadImageUrl("f3")).resolves.toContain("f3");
  });
  it("force bypasses the cache", async () => {
    await loadImageUrl("f4");
    await loadImageUrl("f4", true);
    expect(url).toHaveBeenCalledTimes(2);
  });
});
