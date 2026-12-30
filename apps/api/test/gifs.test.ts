import { createExecutionContext, env, waitOnExecutionContext } from "cloudflare:test";
import { beforeAll, describe, expect, it } from "vitest";
import { GIF_HOST } from "@big-brain/validation";
import worker from "../src/index";
import { seedPeople, sessionFor } from "./helpers";

const WHO = ["usr_imran", "usr_farhan", "usr_tanvir"]; // Member, Admin, Superadmin
/* The KLIPY key goes to signed-in people only; their browsers call KLIPY themselves (decision 0025). */

async function key(who: string | null, e: typeof env): Promise<Response> {
  const ctx = createExecutionContext();
  const headers: Record<string, string> = { accept: "application/json" };
  if (who) headers.cookie = await sessionFor(who);
  const res = await worker.fetch(new Request("https://brain.test/api/v1/chat/gifs/key", { headers }), e, ctx);
  await waitOnExecutionContext(ctx);
  return res;
}
const withKey: typeof env = { ...env, KLIPY_API_KEY: "test-key" };

beforeAll(seedPeople);

describe("GET /v1/chat/gifs/key", () => {
  it("gives the key to every level, and is never cached", async () => {
    for (const who of WHO) {
      const res = await key(who, withKey);
      expect(res.status).toBe(200);
      expect(await res.json()).toEqual({ key: "test-key" });
      expect(res.headers.get("cache-control")).toBe("no-store");
    }
  });

  it("refuses people who are not signed in", async () => {
    const res = await key(null, withKey);
    expect(res.status).toBe(401);
    expect(await res.text()).not.toContain("test-key");
  });

  it("says when the key is missing", async () => {
    const res = await key(WHO[0]!, { ...env, KLIPY_API_KEY: undefined });
    expect(res.status).toBe(503);
    expect(((await res.json()) as { error: { details: unknown } }).error.details).toEqual({ notConfigured: true });
  });
});

describe("GIF_HOST", () => {
  it("accepts the library's hosts only", () => {
    expect(GIF_HOST.test("https://static.klipy.com/ii/a/b/c.webp")).toBe(true);
    expect(GIF_HOST.test("https://static2.klipy.com/ii/a/b/c.webp")).toBe(true);
    expect(GIF_HOST.test("https://media3.giphy.com/media/a/giphy.gif")).toBe(true);
    expect(GIF_HOST.test("https://evil.example.com/static.klipy.com/a.gif")).toBe(false);
    expect(GIF_HOST.test("https://static.klipy.com.evil.example.com/a.gif")).toBe(false);
    expect(GIF_HOST.test("http://static.klipy.com/a.gif")).toBe(false);
  });
});
