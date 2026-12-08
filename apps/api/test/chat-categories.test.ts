import { createExecutionContext, env, waitOnExecutionContext } from "cloudflare:test";
import { schema } from "@big-brain/db";
import type { ChannelGroups, ChannelSummary, ChatCategory, VoiceChannel } from "@big-brain/types";
import { eq } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import worker from "../src/index";
import { seed as chatSeed } from "../src/modules/chat/seed";
import { seed as projectsSeed } from "../src/modules/projects/seed";
import { seed as voiceSeed } from "../src/modules/voice/seed";
import { call, db, json, seedModule, seedPeople, sessionFor } from "./helpers";

/*
 * Chat sidebar categories (Discord style): text and voice channels share automatic categories (Information,
 * one per project, Channels, Company, Lab), and Admins add their own, order them and move channels between them.
 * usr_misbah is a Member of Scriptor and Ledger Mobile; usr_farhan an Admin; usr_tanvir a Superadmin.
 */

const MEMBER = "usr_misbah";
const ADMIN = "usr_farhan";
const voiceEnv = { ...env, VOICE_ENABLED: "true", REALTIME_APP_ID: "app-1", REALTIME_APP_TOKEN: "app-token", TURN_KEY_ID: "turn-1", TURN_KEY_API_TOKEN: "turn-token" };

const groups = (as: string) => json<ChannelGroups>("GET", "/api/v1/conversations", { as });
const all = (g: ChannelGroups): ChannelSummary[] => [...g.projects, ...g.company, ...g.private, ...g.direct];
const find = (g: ChannelGroups, id: string) => all(g).find((c) => c.id === id) as ChannelSummary;

async function voiceChannels(as: string): Promise<VoiceChannel[]> {
  const ctx = createExecutionContext();
  const res = await worker.fetch(new Request("https://brain.test/api/v1/voice/channels", { headers: { accept: "application/json", cookie: await sessionFor(as) } }), voiceEnv as typeof env, ctx);
  await waitOnExecutionContext(ctx);
  expect(res.status).toBe(200);
  return ((await res.json()) as { items: VoiceChannel[] }).items;
}

beforeAll(async () => {
  await seedPeople();
  await seedModule(projectsSeed);
  await seedModule(chatSeed);
  await seedModule(voiceSeed);
});

describe("automatic categories", () => {
  it("are Information, Text channels and Voice channels, Discord style", async () => {
    const g = await groups(MEMBER);
    expect(g.canManageCategories).toBe(false);
    expect(g.categories.map((c) => c.id)).toEqual(["cat_info", "cat_channels", "cat_voice"]);
    expect(g.categories.map((c) => c.name)).toEqual(["Information", "Text channels", "Voice channels"]);
    expect(find(g, "ch_announcements").categoryId).toBe("cat_info");
    // Project, company and private channels are all text channels.
    expect(find(g, "ch_scriptor").categoryId).toBe("cat_channels");
    expect(find(g, "ch_general").categoryId).toBe("cat_channels");
    expect(g.direct.every((d) => d.categoryId === null)).toBe(true);
    // The per-project, Company and Lab categories from before are gone.
    expect((await call("PUT", "/api/v1/chat/categories/cat_prj_prj_scriptor/channels", { as: ADMIN, body: { text: [], voice: [] } })).status).toBe(404);
    expect((await call("PUT", "/api/v1/chat/categories/cat_lab/channels", { as: ADMIN, body: { text: [], voice: [] } })).status).toBe(404);
  });

  it("put every voice channel in the dedicated Voice channels group", async () => {
    const channels = await voiceChannels(MEMBER);
    expect(channels.length).toBeGreaterThan(0);
    expect(channels.every((c) => c.categoryId === "cat_voice")).toBe(true);
  });
});

describe("arranging (Admins and Superadmins)", () => {
  it("is refused to Members", async () => {
    expect((await call("POST", "/api/v1/chat/categories", { as: MEMBER, body: { name: "Mine" } })).status).toBe(403);
    expect((await call("PUT", "/api/v1/chat/categories/order", { as: MEMBER, body: { ids: ["cat_channels"] } })).status).toBe(403);
    expect((await call("PUT", "/api/v1/chat/categories/cat_channels/channels", { as: MEMBER, body: { text: [], voice: [] } })).status).toBe(403);
  });

  it("creates, renames and orders categories; automatic ones keep their names", async () => {
    const made = await json<ChatCategory>("POST", "/api/v1/chat/categories", { as: ADMIN, body: { name: "Events" }, status: 201 });
    expect(made).toMatchObject({ kind: "custom", name: "Events" });
    expect((await call("POST", "/api/v1/chat/categories", { as: ADMIN, body: { name: "events" } })).status).toBe(400);
    expect((await call("POST", "/api/v1/chat/categories", { as: ADMIN, body: { name: "  " } })).status).toBe(400);
    expect((await json<ChatCategory>("PATCH", `/api/v1/chat/categories/${made.id}`, { as: ADMIN, body: { name: "Events 2026" } })).name).toBe("Events 2026");
    expect((await call("PATCH", "/api/v1/chat/categories/cat_channels", { as: ADMIN, body: { name: "Science" } })).status).toBe(400);
    // New custom categories go last; then the Admin moves it to the top.
    const before = (await groups(ADMIN)).categories.map((c) => c.id);
    // Below the other categories, above Voice channels.
    expect(before.at(-1)).toBe("cat_voice");
    expect(before.at(-2)).toBe(made.id);
    await call("PUT", "/api/v1/chat/categories/order", { as: ADMIN, body: { ids: [made.id, ...before.filter((id) => id !== made.id)] } });
    expect((await groups(MEMBER)).categories[0]?.id).toBe(made.id);
    // An unknown id is refused.
    expect((await call("PUT", "/api/v1/chat/categories/order", { as: ADMIN, body: { ids: ["cat_nope"] } })).status).toBe(404);
  });

  it("moves text and voice channels into a category, and back to their own", async () => {
    const events = (await groups(ADMIN)).categories.find((c) => c.kind === "custom") as ChatCategory;
    const voiceId = (await voiceChannels(ADMIN)).find((c) => c.projectId === "prj_scriptor")?.id as string;
    expect((await call("PUT", `/api/v1/chat/categories/${events.id}/channels`, { as: ADMIN, body: { text: ["ch_general", "ch_scriptor"], voice: [voiceId] } })).status).toBe(204);
    const g = await groups(MEMBER);
    expect(find(g, "ch_general")).toMatchObject({ categoryId: events.id, position: 0 });
    expect(find(g, "ch_scriptor")).toMatchObject({ categoryId: events.id, position: 10 });
    expect((await voiceChannels(MEMBER)).find((c) => c.id === voiceId)?.categoryId).toBe(events.id);

    // Back to its own category: the choice is forgotten.
    await call("PUT", "/api/v1/chat/categories/cat_channels/channels", { as: ADMIN, body: { text: ["ch_scriptor"], voice: [] } });
    expect((await db().select().from(schema.conversations).where(eq(schema.conversations.id, "ch_scriptor")).get())?.categoryId).toBeNull();
    // DMs and unknown channels cannot be placed.
    const dm = (await groups(MEMBER)).direct[0]?.id as string;
    expect((await call("PUT", `/api/v1/chat/categories/${events.id}/channels`, { as: ADMIN, body: { text: [dm], voice: [] } })).status).toBe(404);
    expect((await call("PUT", `/api/v1/chat/categories/${events.id}/channels`, { as: ADMIN, body: { text: [], voice: ["lng_nope"] } })).status).toBe(404);
  });

  it("deletes a custom category, sending its channels back to their own, audited", async () => {
    const events = (await groups(ADMIN)).categories.find((c) => c.kind === "custom") as ChatCategory;
    const voiceId = (await voiceChannels(ADMIN)).find((c) => c.categoryId === events.id)?.id as string;
    expect((await call("DELETE", "/api/v1/chat/categories/cat_info", { as: ADMIN })).status).toBe(400);
    expect((await call("DELETE", `/api/v1/chat/categories/${events.id}`, { as: ADMIN })).status).toBe(204);
    const g = await groups(MEMBER);
    expect(g.categories.some((c) => c.id === events.id)).toBe(false);
    expect(find(g, "ch_general").categoryId).not.toBe(events.id);
    expect((await voiceChannels(MEMBER)).find((c) => c.id === voiceId)?.categoryId).toBe("cat_voice");
    const actions = (await db().select().from(schema.auditLog).all()).map((r) => r.action);
    expect(actions).toEqual(expect.arrayContaining(["chat.category_created", "chat.category_renamed", "chat.category_deleted"]));
  });
});
