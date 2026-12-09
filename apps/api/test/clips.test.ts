import { env, SELF } from "cloudflare:test";
import { schema } from "@big-brain/db";
import type { Clip, ClipLibrary, ClipPlayback } from "@big-brain/types";
import { eq } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { newId } from "../src/lib/ids";
import { call, db, json, seedPeople } from "./helpers";

/*
 * Clips: library lists and visibility, create with quotas, update and delete permissions, soft delete that
 * frees R2 and quota, Superadmin bulk delete, playback, and the audit row for deleting someone else's clip.
 * File rows are written straight to D1 and R2 (the upload flow itself is covered by the files tests).
 */

const MB = 1024 * 1024;
const MEMBER = "usr_misbah";
const OTHER = "usr_nadia";
const ADMIN = "usr_farhan";
const SUPER = "usr_tanvir";

beforeAll(async () => {
  await seedPeople();
});

/** A confirmed upload owned by `by`, with `size` recorded (the bytes in R2 are tiny). */
async function upload(by: string, module: "clip" | "clip_poster", size: number, contentType = module === "clip" ? "video/mp4" : "image/jpeg") {
  const id = newId("fil");
  const r2Key = `${module}/${id}`;
  await env.FILES.put(r2Key, "x");
  await db().insert(schema.files).values({ id, r2Key, filename: module, contentType, sizeBytes: size, ownerModule: module, uploadedBy: by, createdAt: Date.now(), confirmedAt: Date.now() });
  return { id, r2Key };
}

interface Made { clip: Clip; video: { id: string; r2Key: string }; poster: { id: string; r2Key: string } }
async function make(as: string, title: string, over: Record<string, unknown> = {}, size = 1 * MB): Promise<Made> {
  const video = await upload(as, "clip", size);
  const poster = await upload(as, "clip_poster", 10_000);
  const clip = await json<Clip>("POST", "/api/v1/clips", { as, status: 201, body: { title, visibility: "public", videoFileId: video.id, posterFileId: poster.id, durationMs: 3000, ...over } });
  return { clip, video, poster };
}
const list = (as: string, qs = "") => json<ClipLibrary>("GET", `/api/v1/clips${qs}`, { as });
const titles = (lib: ClipLibrary) => lib.clips.map((c) => c.title);
const exists = async (key: string) => (await env.FILES.head(key)) !== null;

describe("create", () => {
  it("makes a clip from the caller's own confirmed uploads and records the stored size", async () => {
    const { clip } = await make(MEMBER, "Create basic", {}, 3 * MB);
    expect(clip).toMatchObject({ title: "Create basic", system: false, visibility: "public", sizeBytes: 3 * MB, durationMs: 3000, mine: true, canManage: true });
    expect(clip.owner?.id).toBe(MEMBER);
  });

  it("needs a session", async () => {
    expect((await call("POST", "/api/v1/clips", { body: { title: "x", videoFileId: "a", durationMs: 2000 } })).status).toBe(401);
  });

  it("refuses a video that is not the caller's, not confirmed, not an MP4 or already used", async () => {
    const theirs = await upload(OTHER, "clip", MB);
    const body = (videoFileId: string, extra = {}) => ({ title: "Bad", videoFileId, durationMs: 2000, ...extra });
    expect((await call("POST", "/api/v1/clips", { as: MEMBER, body: body(theirs.id) })).status).toBe(400);
    const pending = newId("fil");
    await db().insert(schema.files).values({ id: pending, r2Key: `clip/${pending}`, filename: "p", contentType: "video/mp4", sizeBytes: MB, ownerModule: "clip", uploadedBy: MEMBER, createdAt: Date.now() });
    expect((await call("POST", "/api/v1/clips", { as: MEMBER, body: body(pending) })).status).toBe(400);
    const webm = await upload(MEMBER, "clip", MB, "video/webm");
    expect((await call("POST", "/api/v1/clips", { as: MEMBER, body: body(webm.id) })).status).toBe(400);
    const wrongModule = await upload(MEMBER, "clip_poster", 1000);
    expect((await call("POST", "/api/v1/clips", { as: MEMBER, body: body(wrongModule.id) })).status).toBe(400);
    const { video } = await make(MEMBER, "Used once");
    expect((await call("POST", "/api/v1/clips", { as: MEMBER, body: body(video.id) })).status).toBe(400);
  });

  it("refuses a poster that is not the caller's or not JPEG or WebP", async () => {
    const video = await upload(MEMBER, "clip", MB);
    const theirs = await upload(OTHER, "clip_poster", 1000);
    const png = await upload(MEMBER, "clip_poster", 1000, "image/png");
    for (const posterFileId of [theirs.id, png.id]) {
      const res = await call("POST", "/api/v1/clips", { as: MEMBER, body: { title: "Poster", videoFileId: video.id, posterFileId, durationMs: 2000 } });
      expect(res.status).toBe(400);
    }
  });

  it("checks types and size when the upload ticket is made, for clips only", async () => {
    const ticket = (body: Record<string, unknown>) => call("POST", "/api/v1/files/upload-url", { as: MEMBER, body: { fileName: "a", ...body } });
    expect((await ticket({ ownerModule: "clip", contentType: "video/mp4", size: MB })).status).toBe(200);
    expect((await ticket({ ownerModule: "clip", contentType: "video/webm", size: MB })).status).toBe(400);
    expect((await ticket({ ownerModule: "clip", contentType: "video/mp4", size: 16 * MB })).status).toBe(400);
    expect((await ticket({ ownerModule: "clip_poster", contentType: "image/webp", size: 1000 })).status).toBe(200);
    expect((await ticket({ ownerModule: "clip_poster", contentType: "video/mp4", size: 1000 })).status).toBe(400);
  });

  it("only lets a Superadmin add a system clip, which has no owner and no quota", async () => {
    const video = await upload(MEMBER, "clip", MB);
    const res = await call("POST", "/api/v1/clips", { as: MEMBER, body: { title: "Sneaky", system: true, videoFileId: video.id, durationMs: 2000 } });
    expect(res.status).toBe(403);
    const sys = await make(SUPER, "System one", { system: true });
    expect(sys.clip).toMatchObject({ system: true, owner: null, mine: false, canManage: true });
    const asMember = await list(MEMBER);
    expect(asMember.clips.find((c) => c.title === "System one")).toMatchObject({ system: true, canManage: false });
  });

  it("enforces 100 MB per person on the stored size and frees the room when a clip is deleted", async () => {
    const first = await make("usr_ayesha", "Quota a", {}, 15 * MB);
    for (let i = 0; i < 5; i++) await make("usr_ayesha", `Quota fill ${i}`, {}, 15 * MB);
    expect((await list("usr_ayesha")).usage.mineBytes).toBe(90 * MB);
    const video = await upload("usr_ayesha", "clip", 15 * MB);
    const res = await call("POST", "/api/v1/clips", { as: "usr_ayesha", body: { title: "Too much", videoFileId: video.id, durationMs: 2000 } });
    expect(res.status).toBe(400);
    expect(((await res.json()) as { error: { message: string } }).error.message).toBe("You have used 90 MB of 100 MB. Delete a clip to make room.");
    // The upload ticket refuses early too.
    const ticket = await call("POST", "/api/v1/files/upload-url", { as: "usr_ayesha", body: { fileName: "a", contentType: "video/mp4", size: 15 * MB, ownerModule: "clip" } });
    expect(ticket.status).toBe(400);
    expect((await call("DELETE", `/api/v1/clips/${first.clip.id}`, { as: "usr_ayesha" })).status).toBe(204);
    expect((await list("usr_ayesha")).usage.mineBytes).toBe(75 * MB);
    await json<Clip>("POST", "/api/v1/clips", { as: "usr_ayesha", status: 201, body: { title: "Fits now", videoFileId: video.id, durationMs: 2000 } });
  });

  it("enforces the 1 GB library limit, and system clips do not count", async () => {
    const d = db();
    const now = Date.now();
    await d.insert(schema.clips).values({ id: newId("clp"), title: "Filler", ownerId: "usr_rafi", videoFileId: "none", sizeBytes: 1024 * MB - 20 * MB - (await list(MEMBER)).usage.totalBytes, durationMs: 1000, createdAt: now, updatedAt: now });
    const total = (await list(MEMBER)).usage;
    expect(total.totalBytes).toBe(1024 * MB - 20 * MB);
    const sysSize = await make(SUPER, "System big", { system: true }, 15 * MB);
    expect((await list(MEMBER)).usage.totalBytes).toBe(total.totalBytes);
    expect(sysSize.clip.sizeBytes).toBe(15 * MB);
    const ok = await call("POST", "/api/v1/clips", { as: OTHER, body: { title: "Last fits", videoFileId: (await upload(OTHER, "clip", 15 * MB)).id, durationMs: 2000 } });
    expect(ok.status).toBe(201);
    const full = await call("POST", "/api/v1/clips", { as: "usr_monir", body: { title: "Library full", videoFileId: (await upload("usr_monir", "clip", 15 * MB)).id, durationMs: 2000 } });
    expect(full.status).toBe(400);
    expect(((await full.json()) as { error: { message: string } }).error.message).toBe("The clip library is full. Ask a Superadmin to clear some space.");
    await d.delete(schema.clips).where(eq(schema.clips.title, "Filler"));
  });
});

describe("library", () => {
  let mineSecret: Made;
  beforeAll(async () => {
    mineSecret = await make(MEMBER, "Lib private alpha", { visibility: "private" });
    await make(MEMBER, "Lib public beta");
    await make(OTHER, "Lib other secret", { visibility: "private" });
    await make(OTHER, "Lib other public");
  });

  it("shows a Member system clips, public clips and their own private ones, not another's private", async () => {
    const t = titles(await list(MEMBER));
    expect(t).toContain("System one");
    expect(t).toContain("Lib public beta");
    expect(t).toContain("Lib other public");
    expect(t).toContain("Lib private alpha");
    expect(t).not.toContain("Lib other secret");
    const nadia = titles(await list(OTHER));
    expect(nadia).toContain("Lib other secret");
    expect(nadia).not.toContain("Lib private alpha");
  });

  it("shows a Superadmin everything, but an Admin only what a Member sees", async () => {
    expect(titles(await list(SUPER))).toEqual(expect.arrayContaining(["Lib private alpha", "Lib other secret"]));
    const admin = titles(await list(ADMIN));
    expect(admin).not.toContain("Lib private alpha");
    expect(admin).toContain("Lib other public");
  });

  it("Mine is the caller's own clips, public and private, never system ones", async () => {
    const lib = await list(MEMBER, "?tab=mine");
    expect(lib.clips.every((c) => c.mine && !c.system)).toBe(true);
    expect(titles(lib)).toEqual(expect.arrayContaining(["Lib private alpha", "Lib public beta"]));
    expect(titles(lib)).not.toContain("System one");
    const superMine = titles(await list(SUPER, "?tab=mine"));
    expect(superMine).not.toContain("Lib other secret");
    expect(superMine).not.toContain("System one");
  });

  it("searches titles without case and treats % and _ as plain characters", async () => {
    expect(titles(await list(MEMBER, "?q=LIB PUBLIC"))).toEqual(["Lib public beta"]);
    expect(titles(await list(MEMBER, "?q=%25"))).toEqual([]);
  });

  it("lists newest first and reports usage without system or deleted clips", async () => {
    const lib = await list(MEMBER);
    const times = lib.clips.map((c) => Date.parse(c.createdAt));
    expect([...times].sort((a, b) => b - a)).toEqual(times);
    const mine = lib.clips.filter((c) => c.mine).reduce((n, c) => n + c.sizeBytes, 0);
    expect(lib.usage.mineBytes).toBe(mine);
    expect(lib.usage.mineLimitBytes).toBe(100 * MB);
    expect(lib.usage.totalLimitBytes).toBe(1024 * MB);
    await call("DELETE", `/api/v1/clips/${mineSecret.clip.id}`, { as: MEMBER });
    expect(titles(await list(MEMBER))).not.toContain("Lib private alpha");
  });

  it("needs a session", async () => {
    expect((await call("GET", "/api/v1/clips")).status).toBe(401);
  });
});

describe("update and delete permissions", () => {
  it("lets the owner rename and change visibility, and refuses another Member and an Admin", async () => {
    const { clip } = await make(MEMBER, "Perm edit");
    const patched = await json<Clip>("PATCH", `/api/v1/clips/${clip.id}`, { as: MEMBER, body: { title: "Perm renamed", visibility: "private" } });
    expect(patched).toMatchObject({ title: "Perm renamed", visibility: "private" });
    expect((await call("PATCH", `/api/v1/clips/${clip.id}`, { as: OTHER, body: { title: "Mine now" } })).status).toBe(403);
    expect((await call("PATCH", `/api/v1/clips/${clip.id}`, { as: ADMIN, body: { title: "Mine now" } })).status).toBe(403);
    expect((await call("PATCH", `/api/v1/clips/${clip.id}`, { as: MEMBER, body: {} })).status).toBe(400);
    const bySuper = await json<Clip>("PATCH", `/api/v1/clips/${clip.id}`, { as: SUPER, body: { title: "Perm by super" } });
    expect(bySuper.title).toBe("Perm by super");
  });

  it("keeps system clips for Superadmins", async () => {
    const { clip } = await make(SUPER, "Perm system", { system: true });
    expect((await call("PATCH", `/api/v1/clips/${clip.id}`, { as: ADMIN, body: { title: "x" } })).status).toBe(403);
    expect((await call("DELETE", `/api/v1/clips/${clip.id}`, { as: MEMBER })).status).toBe(403);
    expect((await call("DELETE", `/api/v1/clips/${clip.id}`, { as: SUPER })).status).toBe(204);
  });

  it("refuses delete to another Member and an Admin, and 404s an unknown id", async () => {
    const { clip } = await make(MEMBER, "Perm delete");
    expect((await call("DELETE", `/api/v1/clips/${clip.id}`, { as: OTHER })).status).toBe(403);
    expect((await call("DELETE", `/api/v1/clips/${clip.id}`, { as: ADMIN })).status).toBe(403);
    expect((await call("DELETE", "/api/v1/clips/clp_missing", { as: MEMBER })).status).toBe(404);
  });
});

describe("delete", () => {
  it("soft deletes, removes both R2 objects, frees quota and writes no audit row for the owner", async () => {
    const before = (await list(MEMBER)).usage.mineBytes;
    const made = await make(MEMBER, "Del own", {}, 4 * MB);
    expect(await exists(made.video.r2Key)).toBe(true);
    expect(await exists(made.poster.r2Key)).toBe(true);
    expect((await list(MEMBER)).usage.mineBytes).toBe(before + 4 * MB);
    expect((await call("DELETE", `/api/v1/clips/${made.clip.id}`, { as: MEMBER })).status).toBe(204);
    expect(await exists(made.video.r2Key)).toBe(false);
    expect(await exists(made.poster.r2Key)).toBe(false);
    expect((await list(MEMBER)).usage.mineBytes).toBe(before);
    const row = await db().select().from(schema.clips).where(eq(schema.clips.id, made.clip.id)).get();
    expect(row?.deletedAt).toBeGreaterThan(0);
    expect(row?.deletedBy).toBe(MEMBER);
    // The file rows stay: nothing is hard-deleted.
    expect(await db().select().from(schema.files).where(eq(schema.files.id, made.video.id)).get()).toBeTruthy();
    const audit = await db().select().from(schema.auditLog).where(eq(schema.auditLog.targetId, made.clip.id)).all();
    expect(audit).toHaveLength(0);
    expect((await call("DELETE", `/api/v1/clips/${made.clip.id}`, { as: MEMBER })).status).toBe(404);
  });

  it("audits a Superadmin deleting someone else's clip", async () => {
    const made = await make(MEMBER, "Del audited");
    expect((await call("DELETE", `/api/v1/clips/${made.clip.id}`, { as: SUPER })).status).toBe(204);
    const audit = await db().select().from(schema.auditLog).where(eq(schema.auditLog.targetId, made.clip.id)).all();
    expect(audit).toHaveLength(1);
    expect(audit[0]).toMatchObject({ action: "clip.deleted", targetType: "clip", targetLabel: "Del audited", actorId: SUPER });
  });
});

describe("bulk delete", () => {
  it("is Superadmin only", async () => {
    for (const as of [MEMBER, ADMIN]) expect((await call("POST", "/api/v1/clips/remove", { as, body: { ids: ["clp_x"] } })).status).toBe(403);
    expect((await call("POST", "/api/v1/clips/remove", { as: SUPER, body: { ids: [] } })).status).toBe(400);
  });

  it("deletes a batch, empties R2, audits others' clips, skips unknown ids and returns the rest to call again", async () => {
    const made: Made[] = [];
    for (let i = 0; i < 27; i++) made.push(await make(i % 2 ? MEMBER : OTHER, `Bulk ${i}`));
    const ids = ["clp_unknown", ...made.map((m) => m.clip.id)];
    const first = await json<{ removed: number; remaining: string[] }>("POST", "/api/v1/clips/remove", { as: SUPER, body: { ids } });
    expect(first.removed).toBe(24);
    expect(first.remaining).toHaveLength(3);
    const second = await json<{ removed: number; remaining: string[] }>("POST", "/api/v1/clips/remove", { as: SUPER, body: { ids: first.remaining } });
    expect(second).toEqual({ removed: 3, remaining: [] });
    for (const m of made) {
      expect(await exists(m.video.r2Key)).toBe(false);
      expect(await exists(m.poster.r2Key)).toBe(false);
    }
    expect(titles(await list(SUPER)).some((t) => t.startsWith("Bulk "))).toBe(false);
    const audit = await db().select().from(schema.auditLog).where(eq(schema.auditLog.action, "clip.deleted")).all();
    expect(audit.filter((a) => made.some((m) => m.clip.id === a.targetId))).toHaveLength(27);
  });
});

describe("play", () => {
  it("gives any signed-in person signed links to a public or someone else's private clip", async () => {
    const { clip } = await make(OTHER, "Play private", { visibility: "private" });
    const play = await json<ClipPlayback>("GET", `/api/v1/clips/${clip.id}/play`, { as: MEMBER });
    expect(play.durationMs).toBe(3000);
    expect(play.videoUrl).toContain("/blob?");
    expect(play.posterUrl).toContain("/blob?");
    const blob = await SELF.fetch(play.videoUrl.replace(/^https?:\/\/[^/]+/, "https://brain.test"));
    expect(blob.status).toBe(200);
    expect(await blob.text()).toBe("x");
    expect((await call("GET", `/api/v1/clips/${clip.id}/play`)).status).toBe(401);
  });

  it("gives null for a missing poster", async () => {
    const video = await upload(MEMBER, "clip", MB);
    const clip = await json<Clip>("POST", "/api/v1/clips", { as: MEMBER, status: 201, body: { title: "Play no poster", videoFileId: video.id, durationMs: 2000 } });
    expect((await json<ClipPlayback>("GET", `/api/v1/clips/${clip.id}/play`, { as: OTHER })).posterUrl).toBeNull();
  });

  it("answers a deleted or unknown clip with 404 and the removed message", async () => {
    const { clip } = await make(MEMBER, "Play gone");
    await call("DELETE", `/api/v1/clips/${clip.id}`, { as: MEMBER });
    for (const id of [clip.id, "clp_nope"]) {
      const res = await call("GET", `/api/v1/clips/${id}/play`, { as: OTHER });
      expect(res.status).toBe(404);
      expect(await res.json()).toMatchObject({ error: { code: "not_found", message: "This clip was removed." } });
    }
  });

  it("lets every signed-in person read the clip files through the file URL route", async () => {
    const { video, poster } = await make(MEMBER, "Play files");
    for (const id of [video.id, poster.id]) expect((await call("GET", `/api/v1/files/${id}/url`, { as: OTHER })).status).toBe(200);
  });
});
