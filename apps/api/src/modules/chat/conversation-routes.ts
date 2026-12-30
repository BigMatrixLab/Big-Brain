import { schema } from "@big-brain/db";
import { parseChatSearch, type ChatSearchFilters } from "@big-brain/shared";
import type { ChannelSummary, ChatMessageRecord, ChatPerson, ChatSearchHit } from "@big-brain/types";
import { channelNameProblem } from "./text";
import { chatSearchQuery, conversationMeInput, createConversationInput } from "@big-brain/validation";
import { and, eq, inArray, isNotNull, isNull, ne, or, sql } from "drizzle-orm";
import { Hono, type Context } from "hono";
import type { AppEnv } from "../../env";
import { auditInsert } from "../../common/audit";
import { noticesReadItem } from "../../common/notify";
import { conflict, invalid } from "../../common/errors";
import { apiOrigin } from "../../common/people";
import { requireLevel, requireViewer, type Viewer } from "../../common/session";
import { parseBody, parseQuery } from "../../common/validate";
import { newId } from "../../lib/ids";
import { canRead, findMember, requireAccess, type ConversationRow, type MemberRow } from "./access";
import { channelLink } from "./chat-notify";
import { callConversation, isDemo } from "./do-client";
import type { DoLatestResult, DoSearchFilter } from "./do-types";
import { openDm } from "./dm";
import { chunk } from "./ids";
import { loadActiveChatPeople } from "./people";
import { readPositions, upsertReadRow } from "./read-state";
import { categoriesFor } from "./categories";
import { buildSummaries, conversationMembers, groupChannels, toDetail, type ConvEntry } from "./views";

/** Conversation-level routes (docs/07-api, "Chat"). Messages are in message-routes.ts. */
export const conversationRoutes = new Hono<AppEnv>();

const m = schema.conversationMembers;
const SEARCH_CONVERSATIONS = 40;
const SEARCH_HITS = 50;

function defaultRow(conversationId: string, userId: string, now: number): typeof m.$inferInsert {
  return { conversationId, userId, lastReadAt: now, unreadCount: 0, mentioned: false, muted: false, clearClutter: false, joinedAt: now };
}

/** Every conversation the viewer may read, with their own member row. */
async function readableEntries(c: Context<AppEnv>, viewer: Viewer): Promise<ConvEntry[]> {
  const db = c.var.db;
  const rows = await db
    .select({ conv: schema.conversations, member: m })
    .from(schema.conversations)
    .leftJoin(m, and(eq(m.conversationId, schema.conversations.id), eq(m.userId, viewer.id), isNull(m.leftAt)))
    .where(and(isNull(schema.conversations.deletedAt), or(inArray(schema.conversations.kind, ["company", "project"]), isNotNull(m.userId))))
    .all();
  const entries: ConvEntry[] = rows.filter((r) => canRead(r.conv, r.member, viewer));

  // A company channel is open to everyone: the first time someone lists it, start tracking what they have read.
  const missing = entries.filter((e) => e.conv.kind === "company" && !e.member);
  if (missing.length > 0) {
    const entityIds = (await db.select({ id: schema.userEntities.entityId }).from(schema.userEntities).where(eq(schema.userEntities.userId, viewer.id)).all()).map((r) => r.id);
    const now = Date.now();
    const joining = missing.filter((e) => !e.conv.entityId || entityIds.includes(e.conv.entityId));
    for (const part of chunk(joining, 9)) {
      const values = part.map((e) => defaultRow(e.conv.id, viewer.id, now));
      await db.insert(m).values(values).onConflictDoNothing();
      for (const [i, e] of part.entries()) e.member = { ...(values[i] as typeof m.$inferInsert), lastReadMessageId: null, leftAt: null } as MemberRow;
    }
  }
  return entries;
}

conversationRoutes.get("/v1/conversations", async (c) => {
  const viewer = requireViewer(c);
  const summaries = await buildSummaries(c, viewer, await readableEntries(c, viewer));
  return c.json(groupChannels(summaries, viewer, await categoriesFor(c.var.db, viewer, summaries)));
});

conversationRoutes.get("/v1/conversations/unread-count", async (c) => {
  const viewer = requireViewer(c);
  const row = await c.var.db
    .select({ n: sql<number>`coalesce(sum(${m.unreadCount}), 0)` })
    .from(m)
    .where(and(eq(m.userId, viewer.id), isNull(m.leftAt), eq(m.muted, false)))
    .get();
  return c.json({ count: Number(row?.n ?? 0) });
});

conversationRoutes.get("/v1/conversations/people", async (c) => {
  const viewer = requireViewer(c);
  const people = await loadActiveChatPeople(c.var.db, apiOrigin(c), isDemo(c.env));
  return c.json(people.filter((p) => p.id !== viewer.id).sort((a, b) => a.name.localeCompare(b.name)));
});

/** The typed search: text plus filters (from:, in:, has:, is:, before:, after:). Needs text or at least one filter. */
function searchQueryOf(c: Context<AppEnv>): ChatSearchFilters {
  const parsed = parseChatSearch(parseQuery(c, chatSearchQuery).q);
  if (!parsed.filtered && parsed.text.length < 2) invalid("Type at least 2 characters to search.");
  if (parsed.filtered && parsed.text.length === 1) invalid("Type at least 2 characters to search, or only use filters.");
  return parsed;
}

/** Who `from:` means: anyone whose name has a word starting with it, or whose handle it is. */
async function authorIdsFor(c: Context<AppEnv>, names: string[]): Promise<string[]> {
  const people = await loadActiveChatPeople(c.var.db, apiOrigin(c), isDemo(c.env));
  const wanted = names.map((n) => n.toLowerCase());
  return people.filter((p) => wanted.some((n) => p.handle.toLowerCase() === n || p.name.toLowerCase().split(/\s+/).some((w) => w.startsWith(n)))).map((p) => p.id);
}

/** Asks each conversation's Durable Object, newest hits first. */
async function searchIn(c: Context<AppEnv>, viewer: Viewer, entries: ConvEntry[], search: ChatSearchFilters): Promise<ChatSearchHit[]> {
  const inChannels = search.channels.length
    ? entries.filter((e) => e.conv.kind !== "dm" && search.channels.some((n) => e.conv.name.toLowerCase() === n || e.conv.name.toLowerCase().startsWith(n)))
    : entries;
  const filter: DoSearchFilter = {
    ...(search.from.length ? { authorIds: await authorIdsFor(c, search.from) } : {}),
    ...(search.has.length ? { has: search.has } : {}),
    ...(search.urgent ? { urgent: true } : {}),
    ...(search.afterMs !== null ? { afterMs: search.afterMs } : {}),
    ...(search.beforeMs !== null ? { beforeMs: search.beforeMs } : {}),
  };
  const summaries = await buildSummaries(c, viewer, inChannels);
  const lists = await Promise.all(
    inChannels.map((e) => callConversation<ChatMessageRecord[]>(c, e.conv.id, viewer.id, { op: "search", q: search.text, filter })),
  );
  const hits: ChatSearchHit[] = [];
  lists.forEach((records, i) => {
    const s = summaries[i] as ChannelSummary;
    for (const message of records) hits.push({ message, channel: { id: s.id, kind: s.kind, name: s.name } });
  });
  return hits.sort((a, b) => b.message.createdAt.localeCompare(a.message.createdAt)).slice(0, SEARCH_HITS);
}

// Registered before /:id so "search" is not taken for a conversation id.
conversationRoutes.get("/v1/conversations/search", async (c) => {
  const viewer = requireViewer(c);
  const q = searchQueryOf(c);
  // Each conversation is one Durable Object call, and a request may make 50 subrequests.
  const entries = (await readableEntries(c, viewer))
    .sort((a, b) => (b.conv.lastMessageAt ?? 0) - (a.conv.lastMessageAt ?? 0))
    .slice(0, SEARCH_CONVERSATIONS);
  return c.json(await searchIn(c, viewer, entries, q));
});

conversationRoutes.get("/v1/conversations/:id/search", async (c) => {
  const viewer = requireViewer(c);
  const access = await requireAccess(c, viewer, c.req.param("id"));
  return c.json(await searchIn(c, viewer, [{ conv: access.conv, member: access.member }], searchQueryOf(c)));
});

const FILE_KINDS = { images: "image", documents: "document", links: "link" } as const;

/** The channel Files tab: one kind at a time, newest first, 50 per page. `before` is the previous page's `nextBefore`. */
conversationRoutes.get("/v1/conversations/:id/files", async (c) => {
  const viewer = requireViewer(c);
  const access = await requireAccess(c, viewer, c.req.param("id"));
  const kind = FILE_KINDS[(c.req.query("type") ?? "") as keyof typeof FILE_KINDS];
  if (!kind) invalid("Choose images, documents or links.");
  const rawBefore = c.req.query("before");
  const before = rawBefore ? Date.parse(rawBefore) : NaN;
  if (rawBefore && Number.isNaN(before)) invalid("The before value is not a date.");
  const filter: DoSearchFilter = { has: [kind], ...(Number.isNaN(before) ? {} : { beforeMs: before }) };
  const items = await callConversation<ChatMessageRecord[]>(c, access.conv.id, viewer.id, { op: "search", q: "", filter });
  const last = items[items.length - 1];
  return c.json({ items, nextBefore: items.length >= SEARCH_HITS && last ? last.createdAt : null });
});

/** A member saved this conversation from their browser (Export this channel). The file is built there, so the app reports it here first. */
conversationRoutes.post("/v1/conversations/:id/export-audit", async (c) => {
  const viewer = requireViewer(c);
  const access = await requireAccess(c, viewer, c.req.param("id"));
  const body = (await c.req.json().catch(() => ({}))) as { format?: unknown; count?: unknown };
  const format = ["text", "csv", "json"].includes(String(body.format)) ? String(body.format) : invalid("Choose text, csv or json.");
  const count = Number.isInteger(body.count) && (body.count as number) >= 0 && (body.count as number) <= 1_000_000 ? (body.count as number) : invalid("Say how many messages were saved.");
  await c.var.db.batch([
    auditInsert(c.var.db, c, {
      actorId: viewer.id,
      action: "chat.exported",
      target: { type: "conversation", id: access.conv.id, label: access.conv.name || "Direct message" },
      details: `Saved ${count} messages as ${format} from their own view.`,
    }),
  ]);
  return c.body(null, 204);
});

async function activeUserIds(c: Context<AppEnv>, ids: string[]): Promise<Set<string>> {
  const found = new Set<string>();
  for (const part of chunk(ids)) {
    const rows = await c.var.db
      .select({ id: schema.users.id })
      .from(schema.users)
      .where(and(inArray(schema.users.id, part), eq(schema.users.status, "active")))
      .all();
    for (const r of rows) found.add(r.id);
  }
  return found;
}

async function summaryOf(c: Context<AppEnv>, viewer: Viewer, conv: ConversationRow): Promise<ChannelSummary> {
  const member = await findMember(c.var.db, conv.id, viewer.id);
  return (await buildSummaries(c, viewer, [{ conv, member }]))[0] as ChannelSummary;
}

conversationRoutes.post("/v1/conversations", async (c) => {
  const body = await parseBody(c, createConversationInput);
  if (body.kind === "dm") {
    const viewer = requireViewer(c);
    const others = [...new Set(body.personIds)].filter((id) => id !== viewer.id);
    if (others.length === 0) invalid("Pick at least one person.");
    if (others.length > 8) invalid("A group message can have up to 9 people. Make a channel for more.");
    const active = await activeUserIds(c, others);
    if (others.some((id) => !active.has(id))) invalid("One of the people you picked cannot get messages.");
    return c.json(await summaryOf(c, viewer, await openDm(c.var.db, viewer.id, others)));
  }

  const viewer = requireLevel(c, "admin", "Only Admins and Superadmins create channels.");
  const db = c.var.db;
  const name = body.name.trim().toLowerCase();
  const problem = channelNameProblem(name);
  if (problem) invalid(problem, { name: problem });
  const taken = await db
    .select({ id: schema.conversations.id })
    .from(schema.conversations)
    .where(and(eq(schema.conversations.name, name), ne(schema.conversations.kind, "dm")))
    .get();
  if (taken) conflict(`#${name} already exists. Pick another name.`, { name: "Pick another name." });
  const memberIds = [...new Set([viewer.id, ...body.memberIds])];
  const active = await activeUserIds(c, memberIds);
  if (memberIds.some((id) => !active.has(id))) invalid("One of the people you picked cannot be added.", { memberIds: "Remove the person who cannot be added." });

  const now = Date.now();
  const id = newId("ch", now);
  // A public channel is open to everyone, so only the creator gets a row now; the rest start tracking on first visit.
  const rowIds = body.private ? memberIds : [viewer.id];
  await db.batch([
    db.insert(schema.conversations).values({
      id,
      kind: body.private ? "private" : "company",
      projectId: null,
      entityId: null,
      name,
      topic: body.topic?.trim() || null,
      postLevel: "member",
      dmKey: null,
      lastMessageAt: now,
      createdBy: viewer.id,
      createdAt: now,
    }),
    ...chunk(rowIds, 9).map((part) => db.insert(m).values(part.map((userId) => defaultRow(id, userId, now)))),
  ]);
  await callConversation(c, id, viewer.id, { op: "system", event: "created", text: `${viewer.name} created #${name}` });
  const conv = (await db.select().from(schema.conversations).where(eq(schema.conversations.id, id)).get()) as ConversationRow;
  return c.json(await summaryOf(c, viewer, conv));
});

conversationRoutes.get("/v1/conversations/:id", async (c) => {
  const viewer = requireViewer(c);
  const { conv, member } = await requireAccess(c, viewer, c.req.param("id"));
  const [summaries, members, latest] = await Promise.all([
    buildSummaries(c, viewer, [{ conv, member }]),
    conversationMembers(c, conv),
    callConversation<DoLatestResult>(c, conv.id, viewer.id, { op: "latest" }),
  ]);
  const reads = await readPositions(c.var.db, conv.id, viewer.id, new Set(members.map((p) => p.id)));
  return c.json(toDetail(summaries[0] as ChannelSummary, members, latest.pinnedCount, member, reads));
});

conversationRoutes.patch("/v1/conversations/:id/me", async (c) => {
  const viewer = requireViewer(c);
  const { conv, member } = await requireAccess(c, viewer, c.req.param("id"));
  const input = await parseBody(c, conversationMeInput);
  const now = Date.now();
  const changes: Partial<Pick<MemberRow, "muted" | "notifyLevel" | "clearClutter">> = {};
  // Muted and the level are one setting: muted means "nothing", and unmuting goes back to the default.
  const level = input.notifyLevel ?? (input.muted === undefined ? undefined : input.muted ? "nothing" : "all");
  if (level !== undefined) Object.assign(changes, { notifyLevel: level, muted: level === "nothing" });
  if (input.clearClutter !== undefined) changes.clearClutter = input.clearClutter;
  await c.var.db
    .insert(m)
    .values({ ...defaultRow(conv.id, viewer.id, now), ...changes })
    .onConflictDoUpdate({ target: [m.conversationId, m.userId], set: { ...changes, leftAt: null } });
  const updated: MemberRow = { ...(member ?? ({ ...defaultRow(conv.id, viewer.id, now), lastReadMessageId: null, leftAt: null } as MemberRow)), ...changes };
  if (level === undefined) return c.json({ clearClutter: updated.clearClutter });
  return c.json((await buildSummaries(c, viewer, [{ conv, member: updated }]))[0]);
});

/**
 * Superadmins archive or restore a company, private or project channel they can read.
 * Archived channels are read-only and stay findable; nothing is deleted. The
 * change is audited and leaves a system line in the conversation. Doing it
 * twice is harmless: the second call returns the channel as it is.
 */
async function setChannelArchived(c: Context<AppEnv>, archived: boolean) {
  const viewer = requireLevel(c, "superadmin", "Only Superadmins archive and restore channels.");
  const { conv, member } = await requireAccess(c, viewer, c.req.param("id") ?? "");
  if (conv.kind === "dm") invalid("Direct messages cannot be archived.");
  if ((conv.archivedAt !== null) === archived) return c.json(await summaryOf(c, viewer, conv));

  const db = c.var.db;
  const now = Date.now();
  await db.batch([
    db
      .update(schema.conversations)
      .set(archived ? { archivedAt: now, archivedBy: viewer.id } : { archivedAt: null, archivedBy: null })
      .where(eq(schema.conversations.id, conv.id)),
    auditInsert(db, c, {
      actorId: viewer.id,
      action: archived ? "chat.channel_archived" : "chat.channel_restored",
      target: { type: "conversation", id: conv.id, label: `#${conv.name}` },
      details: archived ? "Read-only now. Nothing was deleted." : "Members can post again.",
    }),
  ]);
  await callConversation(c, conv.id, viewer.id, {
    op: "system",
    event: archived ? "archived" : "restored",
    text: archived ? `${viewer.name} archived #${conv.name}. It is read-only now.` : `${viewer.name} restored #${conv.name}`,
  });
  const updated: ConversationRow = { ...conv, archivedAt: archived ? now : null, archivedBy: archived ? viewer.id : null };
  return c.json((await buildSummaries(c, viewer, [{ conv: updated, member }]))[0]);
}

conversationRoutes.post("/v1/conversations/:id/archive", (c) => setChannelArchived(c, true));
conversationRoutes.post("/v1/conversations/:id/restore", (c) => setChannelArchived(c, false));

conversationRoutes.post("/v1/conversations/:id/read", async (c) => {
  const viewer = requireViewer(c);
  const { conv, member } = await requireAccess(c, viewer, c.req.param("id"));
  const latest = await callConversation<DoLatestResult>(c, conv.id, viewer.id, { op: "latest" });
  // Never before the newest message: its time comes from another machine's clock.
  const now = Math.max(Date.now(), latest.createdAt ?? 0);
  // What the bell says about this channel has been seen too.
  await c.var.db.batch([upsertReadRow(c.var.db, conv, viewer.id, now, latest.id), noticesReadItem(c.var.db, viewer.id, channelLink(conv.id), now)]);
  // Only when they read something new, and only for members: an Admin looking into a project channel is not shown as a reader.
  const before = member?.seenAt ?? 0;
  const isNew = latest.createdAt !== null && before < latest.createdAt;
  if (isNew && (member || conv.kind === "company")) {
    c.executionCtx.waitUntil(callConversation(c, conv.id, viewer.id, { op: "seen", at: now, before }).catch(() => undefined));
  }
  return c.body(null, 204);
});

/**
 * Superadmins delete a company or private channel they can read. It is gone for everyone: it leaves every list and
 * search, its link answers not found, and its name is free again. The row and its messages are kept out of sight,
 * so the audit log can still name it. Project channels go with their project; DMs are never deleted.
 */
conversationRoutes.delete("/v1/conversations/:id", async (c) => {
  const viewer = requireLevel(c, "superadmin", "Only Superadmins delete channels.");
  const { conv } = await requireAccess(c, viewer, c.req.param("id"));
  if (conv.kind === "project") invalid("A project channel goes with its project. Archive the channel, or archive or delete the project.");
  if (conv.kind === "dm") invalid("Direct messages cannot be deleted.");
  const db = c.var.db;
  const now = Date.now();
  await db.batch([
    db
      .update(schema.conversations)
      .set({ deletedAt: now, deletedBy: viewer.id, name: `${conv.name}--deleted-${now.toString(36)}`, categoryId: null })
      .where(eq(schema.conversations.id, conv.id)),
    // Nobody is a member any more: no unread badges, no notifications.
    db.update(m).set({ leftAt: now, unreadCount: 0, mentioned: false }).where(and(eq(m.conversationId, conv.id), isNull(m.leftAt))),
    db.update(schema.savedMessages).set({ deletedAt: now }).where(and(eq(schema.savedMessages.conversationId, conv.id), isNull(schema.savedMessages.deletedAt))),
    auditInsert(db, c, {
      actorId: viewer.id,
      action: "chat.channel_deleted",
      target: { type: "conversation", id: conv.id, label: `#${conv.name}` },
      details: `Deleted #${conv.name}${conv.kind === "private" ? " (private)" : ""}. It is gone for everyone.`,
    }),
  ]);
  return c.body(null, 204);
});
