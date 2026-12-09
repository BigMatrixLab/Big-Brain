import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createApiClient } from "../client";
import { resetMockSettings, setMockSettings } from "../mock/scenario";
import { resetMockChat } from "./chat";
import { resetMockClips, setMockClipRemoveChunk } from "./clips";

// Seed: system "I will be back" + "Hasta la vista"; public: Karim 3 MB, Ayesha 1.2 MB, Misbah 2 MB;
// private: Nadia 380 KB. Default test viewer: usr_misbah (Member). Superadmins: usr_tanvir, usr_monir.
const api = createApiClient({ mode: "mock" });
const as = (viewerId: string) => setMockSettings({ viewerId });
const titles = async (query?: Parameters<typeof api.clips.list>[0]) => (await api.clips.list(query)).clips.map((c) => c.title);
const MB = 1024 * 1024;

/** A File that reports `bytes` as its size without holding that much memory. */
const mp4 = (bytes = 1000) => Object.defineProperty(new File(["x"], "clip.mp4", { type: "video/mp4" }), "size", { value: bytes });
async function upload(bytes: number, extra: Partial<Parameters<typeof api.clips.create>[0]> = {}) {
  const { fileId } = await api.clips.uploadVideo(mp4(bytes));
  return api.clips.create({ title: "My clip", visibility: "public", videoFileId: fileId, durationMs: 3000, ...extra });
}

beforeEach(() => {
  resetMockClips();
  resetMockChat();
  setMockSettings({ scenario: "normal", delayMs: 0, viewerId: "usr_misbah" });
});
afterEach(() => resetMockSettings());

describe("clips mock: list", () => {
  it("all = system + public + my private, newest first", async () => {
    expect(await titles()).toEqual(["Shipped it", "Nice work", "Team cheer", "Hasta la vista", "I will be back"]);
    as("usr_nadia");
    expect(await titles()).toContain("Inside joke");
  });

  it("hides another person's private clip, but a Superadmin sees everything", async () => {
    expect(await titles()).not.toContain("Inside joke");
    as("usr_tanvir");
    expect(await titles()).toContain("Inside joke");
  });

  it("mine = my own clips, never system", async () => {
    expect(await titles({ tab: "mine" })).toEqual(["Shipped it"]);
    as("usr_tanvir");
    expect(await titles({ tab: "mine" })).toEqual([]);
  });

  it("searches the title and counts usage without system clips", async () => {
    expect(await titles({ q: "WILL" })).toEqual(["I will be back"]);
    const { usage } = await api.clips.list();
    expect(usage).toMatchObject({ mineBytes: 2 * 1024 * 1024, mineLimitBytes: 100 * MB, totalLimitBytes: 1024 * MB });
    expect(usage.totalBytes).toBe(2 * MB + 3 * MB + 1200 * 1024 + 380 * 1024);
  });

  it("sets mine, canManage and owner per viewer", async () => {
    const byTitle = async () => Object.fromEntries((await api.clips.list()).clips.map((c) => [c.title, c]));
    let c = await byTitle();
    expect(c["Shipped it"]).toMatchObject({ mine: true, canManage: true });
    expect(c["Team cheer"]).toMatchObject({ mine: false, canManage: false });
    expect(c["I will be back"]).toMatchObject({ system: true, owner: null, canManage: false });
    as("usr_tanvir");
    c = await byTitle();
    expect(c["Team cheer"]).toMatchObject({ canManage: true });
    expect(c["I will be back"]).toMatchObject({ canManage: true });
  });
});

describe("clips mock: create and quotas", () => {
  it("creates from uploaded files and lists it first, with the poster played back", async () => {
    const { fileId: posterFileId } = await api.clips.uploadPoster(new Blob(["x"], { type: "image/jpeg" }));
    const clip = await upload(5000, { title: "  Fresh  ", posterFileId });
    expect(clip).toMatchObject({ title: "Fresh", sizeBytes: 5000, mine: true, system: false, canManage: true, owner: { id: "usr_misbah" } });
    expect((await api.clips.list()).clips[0]!.id).toBe(clip.id);
    const play = await api.clips.play(clip.id);
    expect(play.videoUrl).toMatch(/^blob:|^mock/);
    expect(play.posterUrl).not.toBeNull();
    expect(play.durationMs).toBe(3000);
  });

  it("validates the title, length, type and size", async () => {
    await expect(upload(10, { title: " " })).rejects.toMatchObject({ code: "invalid_input", message: "Give the clip a title." });
    await expect(upload(10, { durationMs: 20_000 })).rejects.toMatchObject({ code: "invalid_input" });
    await expect(api.clips.create({ title: "x", visibility: "public", videoFileId: "nope", durationMs: 3000 })).rejects.toMatchObject({ code: "invalid_input" });
    await expect(api.clips.uploadVideo(new File(["x"], "a.mov", { type: "video/quicktime" }))).rejects.toMatchObject({ code: "invalid_input" });
    await expect(api.clips.uploadVideo(mp4(16 * MB))).rejects.toMatchObject({ code: "invalid_input" });
    await expect(api.clips.uploadPoster(new Blob(["x"], { type: "image/png" }))).rejects.toMatchObject({ code: "invalid_input" });
  });

  it("stops at 100 MB per person with the exact message", async () => {
    for (let i = 0; i < 6; i++) await upload(14 * MB); // 2 MB seeded + 84 = 86
    await expect(upload(15 * MB)).rejects.toMatchObject({
      code: "invalid_input",
      message: "You have used 86 MB of 100 MB. Delete a clip to make room.",
    });
  });

  it("stops at 1 GB in total with the exact message", async () => {
    const people = ["usr_monir", "usr_tanvir", "usr_farhan", "usr_rafi", "usr_sadia", "usr_ayesha", "usr_tahmina", "usr_nadia", "usr_misbah", "usr_imran", "usr_karim"];
    const messages: string[] = [];
    for (const who of people) {
      as(who);
      for (;;) {
        const room = 100 * MB - (await api.clips.list()).usage.mineBytes;
        if (room < 1000) break;
        try {
          await upload(Math.min(15 * MB, room));
        } catch (error) {
          messages.push((error as Error).message);
          break;
        }
      }
    }
    expect(messages).toEqual(["The clip library is full. Ask a Superadmin to clear some space."]);
  });

  it("deleting frees the quota at once", async () => {
    const big = await upload(14 * MB);
    const before = (await api.clips.list()).usage.mineBytes;
    await api.clips.remove(big.id);
    expect((await api.clips.list()).usage.mineBytes).toBe(before - 14 * MB);
  });
});

describe("clips mock: system clips and permissions", () => {
  it("only a Superadmin may add a system clip; it belongs to nobody and counts nowhere", async () => {
    await expect(upload(1000, { system: true })).rejects.toMatchObject({ code: "forbidden", status: 403 });
    as("usr_tanvir");
    const before = (await api.clips.list()).usage;
    const clip = await upload(14 * MB, { system: true, title: "Boss clip" });
    expect(clip).toMatchObject({ system: true, owner: null, mine: false });
    expect((await api.clips.list()).usage).toEqual(before);
    expect(await titles({ tab: "mine" })).toEqual([]);
  });

  it("owner and Superadmin may update and delete; others get 403", async () => {
    await expect(api.clips.update("clip_karim_cheer", { title: "Mine now" })).rejects.toMatchObject({ code: "forbidden" });
    await expect(api.clips.remove("clip_karim_cheer")).rejects.toMatchObject({ code: "forbidden" });
    await expect(api.clips.update("clip_sys_back", { title: "x" })).rejects.toMatchObject({ code: "forbidden" });
    await expect(api.clips.update("clip_misbah_ship", { title: "" })).rejects.toMatchObject({ code: "invalid_input" });
    expect(await api.clips.update("clip_misbah_ship", { title: "Shipped!", visibility: "private" })).toMatchObject({ title: "Shipped!", visibility: "private" });
    as("usr_tanvir");
    await expect(api.clips.update("clip_karim_cheer", { title: "Renamed" })).resolves.toMatchObject({ title: "Renamed" });
    await expect(api.clips.remove("clip_sys_vista")).resolves.toBeUndefined();
    await expect(api.clips.remove("clip_sys_vista")).rejects.toMatchObject({ code: "not_found" });
  });

  it("removeMany is Superadmin only, and loops over partial deletes with progress", async () => {
    await expect(api.clips.removeMany(["clip_karim_cheer"])).rejects.toMatchObject({ code: "forbidden" });
    as("usr_tanvir");
    setMockClipRemoveChunk(2);
    const seen: [number, number][] = [];
    const removed = await api.clips.removeMany(["clip_karim_cheer", "clip_ayesha_nice", "clip_misbah_ship"], (d, t) => seen.push([d, t]));
    expect(removed).toBe(3);
    expect(seen).toEqual([[2, 3], [3, 3]]);
    expect(await titles()).toEqual(["Inside joke", "Hasta la vista", "I will be back"]);
  });
});

describe("clips mock: play and chat", () => {
  it("plays seeded clips from the demo asset", async () => {
    expect(await api.clips.play("clip_sys_back")).toEqual({ videoUrl: "/clips/demo-clip.mp4", posterUrl: "/clips/demo-clip-poster.jpg", durationMs: 3000 });
  });

  it("a removed or unknown clip cannot be played", async () => {
    await api.clips.remove("clip_misbah_ship");
    await expect(api.clips.play("clip_misbah_ship")).rejects.toMatchObject({ code: "not_found", message: "This clip was removed." });
    await expect(api.clips.play("clip_nope")).rejects.toMatchObject({ code: "not_found" });
  });

  it("sends a clip message with empty text, and marks it removed later", async () => {
    const channel = "ch_general";
    const msg = await api.chat.send(channel, { text: "", clipId: "clip_sys_back" });
    expect(msg.media).toEqual({ kind: "clip", title: "I will be back", clipId: "clip_sys_back", durationMs: 3000 });
    expect(msg.text).toBe("");
    as("usr_tanvir");
    await api.clips.remove("clip_sys_back");
    const page = await api.chat.messages(channel);
    expect(page.items.find((m) => m.id === msg.id)!.media).toMatchObject({ clipId: "clip_sys_back", removed: true });
  });

  it("rejects an unknown or removed clip, and another person's private clip", async () => {
    await expect(api.chat.send("ch_general", { text: "", clipId: "clip_nope" })).rejects.toMatchObject({ code: "invalid_input", message: "That clip was removed." });
    await api.clips.remove("clip_misbah_ship");
    await expect(api.chat.send("ch_general", { text: "", clipId: "clip_misbah_ship" })).rejects.toMatchObject({ message: "That clip was removed." });
    await expect(api.chat.send("ch_general", { text: "", clipId: "clip_nadia_secret" })).rejects.toMatchObject({ code: "forbidden" });
    await expect(api.chat.send("ch_general", { text: "" })).rejects.toMatchObject({ code: "invalid_input" });
  });
});

describe("clips http", () => {
  function make(handler: (method: string, path: string, body: unknown) => { status?: number; body?: unknown }) {
    const seen: string[] = [];
    const fakeFetch = (async (url: URL | string, init: RequestInit) => {
      const path = typeof url === "string" ? url : `${url.pathname}${url.search}`;
      seen.push(`${init.method} ${path}`);
      const out = handler(init.method ?? "GET", path, typeof init.body === "string" ? JSON.parse(init.body) : init.body);
      return new Response(out.status === 204 ? null : JSON.stringify(out.body ?? {}), { status: out.status ?? 200 });
    }) as unknown as typeof fetch;
    return { seen, http: createApiClient({ mode: "http", baseUrl: "https://api.example.test", fetch: fakeFetch }) };
  }

  it("calls the documented endpoints", async () => {
    const { seen, http } = make((m, p) => (p.includes("upload-url") ? { body: { fileId: "f1", uploadUrl: "https://up.test/x" } } : { body: {} }));
    await http.clips.list({ tab: "mine", q: "bye" });
    await http.clips.list();
    await http.clips.create({ title: "t", visibility: "public", videoFileId: "f1", durationMs: 3000 });
    await http.clips.update("c 1", { title: "n" });
    await http.clips.remove("c1").catch(() => undefined);
    await http.clips.play("c1");
    expect(await http.clips.uploadVideo(mp4())).toEqual({ fileId: "f1" });
    expect(await http.clips.uploadPoster(new Blob(["x"], { type: "image/jpeg" }))).toEqual({ fileId: "f1" });
    expect(seen).toEqual([
      "GET /v1/clips?tab=mine&q=bye",
      "GET /v1/clips",
      "POST /v1/clips",
      "PATCH /v1/clips/c%201",
      "DELETE /v1/clips/c1",
      "GET /v1/clips/c1/play",
      "POST /v1/files/upload-url",
      "PUT https://up.test/x",
      "POST /v1/files/upload-url",
      "PUT https://up.test/x",
    ]);
  });

  it("sends ownerModule clip and clip_poster", async () => {
    const bodies: unknown[] = [];
    const { http } = make((m, p, body) => {
      if (p.includes("upload-url")) bodies.push(body);
      return { body: { fileId: "f", uploadUrl: "https://up.test/x" } };
    });
    await http.clips.uploadVideo(mp4());
    await http.clips.uploadPoster(new Blob(["x"], { type: "image/jpeg" }));
    expect(bodies).toMatchObject([{ ownerModule: "clip", contentType: "video/mp4" }, { ownerModule: "clip_poster", contentType: "image/jpeg" }]);
  });

  it("removeMany loops until nothing remains and reports progress", async () => {
    const calls: unknown[] = [];
    const { http } = make((m, p, body) => {
      const ids = (body as { ids: string[] }).ids;
      calls.push(ids);
      return { body: { removed: Math.min(2, ids.length), remaining: ids.slice(2) } };
    });
    const progress: [number, number][] = [];
    const removed = await http.clips.removeMany(["a", "b", "c", "d", "e"], (d, t) => progress.push([d, t]));
    expect(removed).toBe(5);
    expect(calls).toEqual([["a", "b", "c", "d", "e"], ["c", "d", "e"], ["e"]]);
    expect(progress).toEqual([[2, 5], [4, 5], [5, 5]]);
  });

  it("removeMany stops on an error and when a call makes no progress", async () => {
    let n = 0;
    const { http } = make(() => (++n === 2 ? { status: 403, body: { error: { code: "forbidden", message: "No." } } } : { body: { removed: 1, remaining: ["b", "c"] } }));
    await expect(http.clips.removeMany(["a", "b", "c"])).rejects.toMatchObject({ code: "forbidden" });
    const stuck = make(() => ({ body: { removed: 0, remaining: ["a"] } }));
    await expect(stuck.http.clips.removeMany(["a"])).rejects.toMatchObject({ code: "server_error" });
  });

  it("turns a 404 on play into not_found", async () => {
    const { http } = make(() => ({ status: 404, body: { error: { code: "internal", message: "x" } } }));
    await expect(http.clips.play("c1")).rejects.toMatchObject({ code: "not_found", message: "This clip was removed." });
  });
});
