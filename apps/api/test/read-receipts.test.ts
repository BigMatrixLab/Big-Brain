import type { ChannelDetail, ChatEvent, ChatMessageRecord, ChatThread } from "@big-brain/types";
import { SELF } from "cloudflare:test";
import { beforeAll, describe, expect, it } from "vitest";
import { seed as chatSeed } from "../src/modules/chat/seed";
import { call, json, seedModule, seedPeople, sessionFor } from "./helpers";

// Read receipts: how far each person has read, in conversations and threads, by request and live.

const MISBAH = "usr_misbah";
const FARHAN = "usr_farhan";
const RAFI = "usr_rafi";
const TANVIR = "usr_tanvir"; // Superadmin, not in every project

beforeAll(async () => {
  await seedPeople();
  await seedModule(chatSeed);
});

const send = (as: string, channel: string, body: Record<string, unknown>) => json<ChatMessageRecord>("POST", `/api/v1/conversations/${channel}/messages`, { as, body });
const read = async (as: string, channel: string) => expect((await call("POST", `/api/v1/conversations/${channel}/read`, { as })).status).toBe(204);
const detail = (as: string, channel: string) => json<ChannelDetail>("GET", `/api/v1/conversations/${channel}`, { as });
const at = async (as: string, channel: string, personId: string) => (await detail(as, channel)).reads.find((r) => r.personId === personId)?.at ?? "";

async function listen(as: string, channel: string) {
  const res = await SELF.fetch(`https://brain.test/ws/conversations/${channel}`, { headers: { upgrade: "websocket", cookie: await sessionFor(as) } });
  const ws = res.webSocket as WebSocket;
  ws.accept();
  const events: ChatEvent[] = [];
  ws.addEventListener("message", (e) => events.push(JSON.parse(String(e.data)) as ChatEvent));
  const reads = () => events.filter((e) => e.type === "read");
  /** Waits for `n` read events, then a little longer for one too many. */
  const settle = async (n: number) => {
    for (let i = 0; i < 50 && reads().length < n; i++) await new Promise((r) => setTimeout(r, 20));
    await new Promise((r) => setTimeout(r, 80));
    return reads();
  };
  return { settle, close: () => ws.close() };
}

describe("a conversation", () => {
  it("moves a person on when they read, tells the others live, and once only", async () => {
    const sent = await send(MISBAH, "ch_ledger", { text: "who read this" });
    expect((await at(MISBAH, "ch_ledger", RAFI)) < sent.createdAt).toBe(true);
    const farhan = await listen(MISBAH, "ch_ledger");
    const self = await listen(RAFI, "ch_ledger");
    await read(RAFI, "ch_ledger");
    await read(RAFI, "ch_ledger");
    const events = await farhan.settle(1);
    expect(events).toEqual([{ type: "read", personId: RAFI, at: expect.any(String), threadRootId: null }]);
    expect(await self.settle(0)).toEqual([]);
    expect((await at(MISBAH, "ch_ledger", RAFI)) >= sent.createdAt).toBe(true);
    // The viewer is not in their own list.
    expect((await detail(RAFI, "ch_ledger")).reads.some((r) => r.personId === RAFI)).toBe(false);
    farhan.close();
    self.close();
  });

  it("works in a direct message, and writing counts as reading", async () => {
    const sent = await send(FARHAN, "dm_farhan_misbah", { text: "dm receipt" });
    expect((await at(MISBAH, "dm_farhan_misbah", FARHAN)) >= sent.createdAt).toBe(true);
    await read(MISBAH, "dm_farhan_misbah");
    expect((await at(FARHAN, "dm_farhan_misbah", MISBAH)) >= sent.createdAt).toBe(true);
  });

  it("stays when a person marks a message as unread", async () => {
    const sent = await send(MISBAH, "ch_ledger", { text: "unread later" });
    await read(RAFI, "ch_ledger");
    const before = await at(MISBAH, "ch_ledger", RAFI);
    expect((await call("POST", `/api/v1/messages/${sent.id}/unread`, { as: RAFI })).status).toBe(200);
    expect(await at(MISBAH, "ch_ledger", RAFI)).toBe(before);
    expect((await detail(RAFI, "ch_ledger")).unreadCount).toBe(1);
  });

  it("does not show a Superadmin who only looks into a project channel", async () => {
    const members = (await detail(TANVIR, "ch_ledger")).members.map((m) => m.id);
    const outside = members.includes(TANVIR) ? "ch_monsoon" : "ch_ledger";
    const insider = (await detail(TANVIR, outside)).members[0]!.id;
    expect((await detail(TANVIR, outside)).members.some((m) => m.id === TANVIR)).toBe(false);
    await send(insider, outside, { text: "looked at from above" });
    const socket = await listen(insider, outside);
    await read(TANVIR, outside);
    expect(await socket.settle(0)).toEqual([]);
    expect((await detail(insider, outside)).reads.some((r) => r.personId === TANVIR)).toBe(false);
    socket.close();
  });

  it("does not hint at a secret message to someone outside it", async () => {
    await read(FARHAN, "ch_scriptor");
    const rafi = await listen(RAFI, "ch_scriptor");
    const misbah = await listen(MISBAH, "ch_scriptor");
    await send(MISBAH, "ch_scriptor", { text: "for Farhan only", secretTo: [FARHAN] });
    await read(FARHAN, "ch_scriptor");
    expect(await misbah.settle(1)).toHaveLength(1);
    expect(await rafi.settle(0)).toEqual([]);
    rafi.close();
    misbah.close();
  });
});

describe("a thread", () => {
  const thread = (as: string, id: string) => json<ChatThread>("GET", `/api/v1/messages/${id}/thread`, { as });
  const readThread = (as: string, id: string) => call("POST", `/api/v1/messages/${id}/thread/read`, { as });

  it("has its own positions: reading the channel does not count", async () => {
    const root = await send(MISBAH, "ch_ledger", { text: "thread receipts" });
    const reply = await send(MISBAH, "ch_ledger", { text: "a reply", threadRootId: root.id });
    await read(RAFI, "ch_ledger");
    expect((await thread(MISBAH, root.id)).reads).toEqual([]);
    const socket = await listen(MISBAH, "ch_ledger");
    expect((await readThread(RAFI, root.id)).status).toBe(204);
    expect((await readThread(RAFI, root.id)).status).toBe(204);
    expect(await socket.settle(1)).toEqual([{ type: "read", personId: RAFI, at: expect.any(String), threadRootId: root.id }]);
    const reads = (await thread(MISBAH, root.id)).reads;
    expect(reads.map((r) => r.personId)).toEqual([RAFI]);
    expect(reads[0]!.at >= reply.createdAt).toBe(true);
    socket.close();
  });

  it("refuses a reply's id, a stranger, and someone outside a secret thread", async () => {
    const root = await send(MISBAH, "ch_scriptor", { text: "secret root", secretTo: [FARHAN] });
    const reply = await send(MISBAH, "ch_scriptor", { text: "secret reply", threadRootId: root.id });
    expect((await readThread(FARHAN, reply.id)).status).toBe(404);
    expect((await readThread(RAFI, root.id)).status).toBe(404);
    const dm = await send(FARHAN, "dm_farhan_misbah", { text: "private root" });
    expect((await readThread(RAFI, dm.id)).status).toBe(403);
    expect((await call("POST", `/api/v1/messages/${root.id}/thread/read`)).status).toBe(401);
  });
});
