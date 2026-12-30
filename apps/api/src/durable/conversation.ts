import { DurableObject } from "cloudflare:workers";
import { createDb } from "@big-brain/db";
import { checkVote, isPollClosed } from "@big-brain/shared";
import type { ChatEvent, ChatMedia, ChatMessageRecord, ChatPerson, ChatPollView } from "@big-brain/types";
import { isEmojiOnly, parseMentions } from "../modules/chat/text";
import { MESSAGE_MAX_CHARS } from "@big-brain/validation";
import { HttpError, forbidden, invalid, notFound } from "../common/errors";
import type { Env } from "../env";
import { newMessageId } from "../modules/chat/ids";
import { loadChatPeople, loadMentionCandidates, loadMentionGroups } from "../modules/chat/people";
import type { DoLatestResult, DoPageResult, DoRequest, DoThreadResult, DoUnreadFromResult, DoWriteResult, WriteMeta } from "../modules/chat/do-types";
import { loadRenderData, toRecord } from "./conversation-render";
import { seedConversation } from "./conversation-seed";
import { ConversationStore, canSee, type MessageRow } from "./conversation-store";

/*
 * One Durable Object per conversation (decision 0006): messages, threads,
 * reactions and pins in its own SQLite storage, plus the live WebSockets.
 *
 * The Worker checks the session and access in D1 and then calls this object over
 * fetch with a verified `viewerId`. Writes arrive that way; after each write this
 * object pushes `message` / `message_updated` events to the open sockets, rendered
 * for each socket's own viewer. WebSockets use the hibernation API.
 */

const PAGE_SIZE = 30;
/** Changes under one merge key (one person, one card) within this long join one activity line. */
const ACTIVITY_MERGE_MS = 5 * 60_000;

/** An activity line stays within the message limit: long merged lines end in an ellipsis. */
function clipActivity(text: string): string {
  return text.length <= MESSAGE_MAX_CHARS ? text : `${text.slice(0, MESSAGE_MAX_CHARS - 3)}...`;
}

interface SocketInfo {
  viewerId: string;
  origin: string;
  demo: boolean;
  person: ChatPerson | null;
}

export class Conversation extends DurableObject<Env> {
  private readonly store: ConversationStore;
  private seeded = false;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.store = new ConversationStore(ctx.storage.sql);
    ctx.blockConcurrencyWhile(async () => {
      this.store.migrate();
    });
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair("ping", "pong"));
  }

  override async fetch(request: Request): Promise<Response> {
    if (request.headers.get("upgrade")?.toLowerCase() === "websocket") return this.accept(request);
    const req = await request.json<DoRequest>();
    try {
      await this.ensureSeeded(req);
      return Response.json(await this.handle(req));
    } catch (e) {
      if (e instanceof HttpError) return Response.json({ error: { code: e.code, message: e.message, details: e.details } }, { status: e.status });
      throw e;
    }
  }

  // ---------- Demo data ----------

  private async ensureSeeded(req: DoRequest): Promise<void> {
    if (this.seeded) return;
    this.seeded = true;
    if (!req.demo || this.store.getMeta("seeded")) return;
    if (this.store.isEmpty()) await seedConversation(this.env, this.store, req.conversationId, (fn) => this.ctx.storage.transactionSync(fn));
    this.store.setMeta("seeded", "1");
  }

  // ---------- Operations ----------

  private async handle(req: DoRequest): Promise<unknown> {
    switch (req.op) {
      case "messages":
        return this.messages(req, req.before);
      case "send":
        return this.send(req);
      case "system":
        return this.system(req);
      case "activity":
        return this.activity(req);
      case "edit":
        return this.edit(req, req.messageId, req.text);
      case "delete":
        return this.setDeleted(req, req.messageId, true);
      case "restore":
        return this.setDeleted(req, req.messageId, false);
      case "react":
        return this.react(req, req.messageId, req.emoji);
      case "vote":
        return this.vote(req, req.messageId, req.options);
      case "closePoll":
        return this.closePoll(req, req.messageId);
      case "pin":
        return this.pin(req, req.messageId, req.pinned);
      case "thread":
        return this.thread(req, req.messageId);
      case "pins":
        return this.render(req, this.store.pinned(req.viewerId));
      case "search":
        return this.render(req, this.store.search(req.q, 50, req.viewerId, req.filter));
      case "get":
        return this.one(req, this.require(req.messageId, req.viewerId));
      case "unreadFrom": {
        const row = this.require(req.messageId, req.viewerId);
        if (row.thread_root_id && !row.also_in_channel) invalid("Mark a message in the channel as unread, not a reply inside a thread.");
        return { createdAt: row.created_at, ...this.store.unreadFrom(row, req.viewerId) } satisfies DoUnreadFromResult;
      }
      case "latest":
        return this.latest(req);
      case "seen":
        this.tellRead(req.viewerId, req.at, req.before, null);
        return null;
      case "seenThread":
        return this.seenThread(req, req.messageId);
    }
  }

  /** A message the viewer may see. A secret message that is not theirs reads as missing, so its existence is not revealed. */
  private require(id: string, viewerId: string): MessageRow {
    const row = this.store.get(id);
    if (!row || !canSee(row, viewerId)) notFound("That message");
    return row;
  }

  private own(id: string, viewerId: string): MessageRow {
    const row = this.require(id, viewerId);
    if (row.author_id !== viewerId) forbidden("You can only change your own messages.");
    return row;
  }

  private latest(req: DoRequest): DoLatestResult {
    const row = this.store.latestInChannel(req.viewerId);
    return { id: row?.id ?? null, createdAt: row?.created_at ?? null, pinnedCount: this.store.pinnedCount(req.viewerId) };
  }

  private async render(req: DoRequest, rows: MessageRow[]): Promise<ChatMessageRecord[]> {
    if (rows.length === 0) return [];
    const data = await loadRenderData(this.env, this.store, rows, { origin: req.origin, demo: req.demo });
    return rows.map((r) => toRecord(r, req.viewerId, data));
  }

  private async one(req: DoRequest, row: MessageRow): Promise<ChatMessageRecord> {
    return (await this.render(req, [row]))[0] as ChatMessageRecord;
  }

  private async messages(req: DoRequest, beforeId: string | undefined): Promise<DoPageResult> {
    const beforeViewer = req.viewerId;
    let before: MessageRow | null = null;
    if (beforeId) {
      before = this.store.get(beforeId) ?? null;
      if (!before || !canSee(before, beforeViewer)) invalid("That page of messages is no longer available. Reload the conversation.");
    }
    const rows = this.store.page(PAGE_SIZE + 1, before, req.viewerId);
    const page = rows.slice(0, PAGE_SIZE).reverse();
    return { items: await this.render(req, page), nextCursor: rows.length > PAGE_SIZE ? ((page[0] as MessageRow).id) : null };
  }

  private meta(row: MessageRow, created: boolean, threadParticipantIds: string[] = [], replyToAuthorId: string | null = null): WriteMeta {
    return {
      createdAt: row.created_at,
      inChannel: row.thread_root_id === null || row.also_in_channel === 1,
      created,
      text: row.body,
      mentionIds: JSON.parse(row.mentions) as string[],
      mentionsEveryone: row.mentions_everyone === 1,
      threadParticipantIds,
      replyToAuthorId,
      audienceIds: row.audience === null ? null : (JSON.parse(row.audience) as string[]),
      urgent: row.urgent === 1,
    };
  }

  /** A time for a new message: now, but never before the newest one (demo history sits at fixed times). */
  private stamp(): number {
    return Math.max(Date.now(), this.store.newestCreatedAt() + 1);
  }

  private async send(req: Extract<DoRequest, { op: "send" }>): Promise<DoWriteResult> {
    const text = req.text.trim();
    if (!text && req.attachments.length === 0 && !req.media) invalid("Write a message or attach a file.");
    if (text.length > MESSAGE_MAX_CHARS) invalid("Messages can be up to 4,000 characters. Split it into two.");
    if (req.clientId) {
      const existing = this.store.byClientId(req.viewerId, req.clientId);
      if (existing) return { record: await this.one(req, existing), meta: this.meta(existing, false) };
    }
    let root: MessageRow | null = null;
    if (req.threadRootId) {
      root = this.require(req.threadRootId, req.viewerId);
      if (root.thread_root_id) invalid("Reply to a message in this conversation.");
    }
    let answered: MessageRow | null = null;
    if (req.replyToId) {
      answered = this.require(req.replyToId, req.viewerId);
      if (root || answered.kind === "system" || (answered.thread_root_id && !answered.also_in_channel)) invalid("Reply to a message in the channel, or use Reply in thread.");
    }
    const parsed = parseMentions(text, await loadMentionCandidates(createDb(this.env.DB)), await loadMentionGroups(createDb(this.env.DB)));
    // Replies to a secret message stay secret to the same people.
    const inherited = root?.audience ?? answered?.audience;
    const audience = inherited ? (JSON.parse(inherited) as string[]) : req.audience ? [...new Set([req.viewerId, ...req.audience])] : null;
    const createdAt = this.stamp();
    const row: MessageRow = {
      id: newMessageId(req.conversationId, createdAt),
      author_id: req.viewerId,
      client_id: req.clientId ?? null,
      kind: req.media?.kind ?? "text",
      system_event: null,
      body: text,
      mentions: JSON.stringify(parsed.ids.slice(0, 50)),
      mentions_everyone: parsed.everyone ? 1 : 0,
      is_bot: 0,
      media: req.media ? JSON.stringify(req.media) : null,
      attachments: JSON.stringify(req.attachments),
      thread_root_id: root?.id ?? null,
      also_in_channel: root && req.alsoInChannel ? 1 : 0,
      edited_at: null,
      deleted_at: null,
      deleted_by: null,
      created_at: createdAt,
      audience: audience ? JSON.stringify(audience) : null,
      urgent: req.urgent ? 1 : 0,
      reply_to_id: answered?.id ?? null,
    };
    this.store.insert(row, isEmojiOnly(text));
    if (root) this.store.setThreadRead(root.id, req.viewerId, createdAt);
    const participants = root
      ? [...new Set([root.author_id, ...this.store.replyAuthors(root.id)].filter((id): id is string => !!id && id !== req.viewerId))]
      : [];
    const record = await this.one(req, row);
    await this.broadcast(req, [row], "message");
    if (root) await this.broadcast(req, [root], "message_updated");
    return { record, meta: this.meta(row, true, participants, answered?.author_id ?? null) };
  }

  private async system(req: Extract<DoRequest, { op: "system" }>): Promise<DoWriteResult> {
    const createdAt = this.stamp();
    const row: MessageRow = {
      id: newMessageId(req.conversationId, createdAt),
      author_id: null,
      client_id: null,
      kind: "system",
      system_event: req.event,
      body: req.text,
      mentions: "[]",
      mentions_everyone: 0,
      is_bot: 0,
      media: null,
      attachments: "[]",
      thread_root_id: null,
      also_in_channel: 0,
      edited_at: null,
      deleted_at: null,
      deleted_by: null,
      created_at: createdAt,
      audience: null,
      urgent: 0,
      reply_to_id: null,
    };
    this.store.insert(row, false);
    await this.broadcast(req, [row], "message");
    return { record: await this.one(req, row), meta: this.meta(row, true) };
  }

  /**
   * A project activity line. Repeated changes under one `mergeKey` (one person, one card) join the line they made
   * last while it is the newest line in the channel and under ACTIVITY_MERGE_MS old, so the channel keeps one line
   * per burst of edits and the order of who did what stays true.
   */
  private async activity(req: Extract<DoRequest, { op: "activity" }>): Promise<DoWriteResult> {
    const now = this.stamp();
    const detail = req.detail?.trim() || null;
    const text = (head: string, details: string[]) => clipActivity(details.length ? `${head}: ${details.join("; ")}` : head);
    if (req.mergeKey) {
      const saved = this.store.getMeta(`merge:${req.mergeKey}`);
      const last = saved ? (JSON.parse(saved) as { id: string; at: number; details: string[] }) : null;
      const row = last ? this.store.get(last.id) : undefined;
      const newest = this.store.latestInChannel(req.viewerId);
      if (last && row && !row.deleted_at && newest?.id === row.id && now - last.at <= ACTIVITY_MERGE_MS) {
        const details = detail && !last.details.includes(detail) ? [...last.details, detail] : last.details;
        this.store.setBody(row.id, text(req.head, details));
        this.store.setMeta(`merge:${req.mergeKey}`, JSON.stringify({ id: row.id, at: now, details }));
        const fresh = this.require(row.id, req.viewerId);
        await this.broadcast(req, [fresh], "message_updated");
        return { record: await this.one(req, fresh), meta: this.meta(fresh, false) };
      }
    }
    const details = detail ? [detail] : [];
    const row: MessageRow = {
      id: newMessageId(req.conversationId, now),
      author_id: null,
      client_id: null,
      kind: "system",
      system_event: "activity",
      body: text(req.head, details),
      mentions: "[]",
      mentions_everyone: 0,
      is_bot: 0,
      media: null,
      attachments: "[]",
      thread_root_id: null,
      also_in_channel: 0,
      edited_at: null,
      deleted_at: null,
      deleted_by: null,
      created_at: now,
      audience: null,
      urgent: 0,
      reply_to_id: null,
    };
    this.store.insert(row, false);
    if (req.mergeKey) this.store.setMeta(`merge:${req.mergeKey}`, JSON.stringify({ id: row.id, at: now, details }));
    await this.broadcast(req, [row], "message");
    return { record: await this.one(req, row), meta: this.meta(row, true) };
  }

  private async edit(req: DoRequest, id: string, text: string): Promise<DoWriteResult> {
    const row = this.own(id, req.viewerId);
    if (row.deleted_at) invalid("This message was deleted.");
    const next = text.trim();
    if (!next && row.attachments === "[]") invalid("Write something, or delete the message instead.");
    if (next.length > MESSAGE_MAX_CHARS) invalid("Messages can be up to 4,000 characters. Split it into two.");
    let changed = false;
    if (next !== row.body) {
      const parsed = parseMentions(next, await loadMentionCandidates(createDb(this.env.DB)), await loadMentionGroups(createDb(this.env.DB)));
      this.store.updateBody(id, next, JSON.stringify(parsed.ids.slice(0, 50)), parsed.everyone, isEmojiOnly(next), row.body, Date.now());
      changed = true;
    }
    const fresh = this.require(id, req.viewerId);
    await this.broadcast(req, [fresh], "message_updated");
    return { record: await this.one(req, fresh), meta: this.meta(fresh, changed) };
  }

  private async setDeleted(req: DoRequest, id: string, deleted: boolean): Promise<DoWriteResult> {
    const row = this.own(id, req.viewerId);
    const changed = deleted ? row.deleted_at === null : row.deleted_at !== null;
    if (changed) this.store.setDeleted(id, deleted ? Date.now() : null, deleted ? req.viewerId : null);
    const fresh = this.require(id, req.viewerId);
    await this.broadcast(req, [fresh], "message_updated");
    return { record: await this.one(req, fresh), meta: this.meta(fresh, changed) };
  }

  private async react(req: DoRequest, id: string, emoji: string): Promise<DoWriteResult> {
    const row = this.require(id, req.viewerId);
    if (row.deleted_at) invalid("This message was deleted.");
    this.store.toggleReaction(id, req.viewerId, emoji, Date.now());
    await this.broadcast(req, [row], "message_updated");
    return { record: await this.one(req, row), meta: this.meta(row, true) };
  }

  private poll(id: string, viewerId: string): { row: MessageRow; media: ChatMedia & { poll: ChatPollView } } {
    const row = this.require(id, viewerId);
    if (row.deleted_at) invalid("This message was deleted.");
    const media = row.media ? (JSON.parse(row.media) as ChatMedia) : null;
    if (media?.kind !== "poll" || !media.poll) invalid("That message is not a poll.");
    return { row, media: media as ChatMedia & { poll: ChatPollView } };
  }

  private async vote(req: DoRequest, id: string, options: number[]): Promise<DoWriteResult> {
    const { row, media } = this.poll(id, req.viewerId);
    const checked = checkVote(media.poll, options, Date.now());
    if (!checked.ok) invalid(checked.message);
    this.store.setPollVotes(id, req.viewerId, checked.picks, Date.now());
    await this.broadcast(req, [row], "message_updated");
    return { record: await this.one(req, row), meta: this.meta(row, false) };
  }

  /** Only the author can end a poll early. */
  private async closePoll(req: DoRequest, id: string): Promise<DoWriteResult> {
    const { row, media } = this.poll(id, req.viewerId);
    if (row.author_id !== req.viewerId) forbidden("Only the person who started the poll can end it.");
    if (!isPollClosed(media.poll, Date.now())) {
      this.store.setMedia(id, JSON.stringify({ ...media, poll: { ...media.poll, closedAt: new Date().toISOString() } }));
    }
    const fresh = this.require(id, req.viewerId);
    await this.broadcast(req, [fresh], "message_updated");
    return { record: await this.one(req, fresh), meta: this.meta(fresh, false) };
  }

  private async pin(req: DoRequest, id: string, pinned: boolean): Promise<DoWriteResult> {
    const row = this.require(id, req.viewerId);
    if (row.deleted_at) invalid("This message was deleted.");
    this.store.setPinned(id, pinned, req.viewerId, Date.now());
    await this.broadcast(req, [row], "message_updated");
    return { record: await this.one(req, row), meta: this.meta(row, true) };
  }

  private async thread(req: DoRequest, id: string): Promise<DoThreadResult> {
    const root = this.require(id, req.viewerId);
    if (root.thread_root_id) notFound("That thread");
    const records = await this.render(req, [root, ...this.store.replies(id, req.viewerId)]);
    const reads = this.store.threadReads(id).filter((r) => r.user_id !== req.viewerId && canSee(root, r.user_id));
    return {
      root: records[0] as ChatMessageRecord,
      replies: records.slice(1),
      reads: reads.map((r) => ({ personId: r.user_id, at: new Date(r.seen_at).toISOString() })),
    };
  }

  /** The viewer read a thread to its end. Opening it again without anything new changes and sends nothing. */
  private seenThread(req: DoRequest, id: string): null {
    const root = this.require(id, req.viewerId);
    if (root.thread_root_id) notFound("That thread");
    const newest = this.store.replies(id, req.viewerId).at(-1)?.created_at ?? root.created_at;
    const before = this.store.threadReads(id).find((r) => r.user_id === req.viewerId)?.seen_at ?? 0;
    if (before >= newest) return null;
    const at = Math.max(Date.now(), newest);
    this.store.setThreadRead(root.id, req.viewerId, at);
    this.tellRead(req.viewerId, at, before, root);
    return null;
  }

  // ---------- Live events ----------

  private sockets(): { ws: WebSocket; info: SocketInfo }[] {
    return this.ctx.getWebSockets().flatMap((ws) => {
      const info = ws.deserializeAttachment() as SocketInfo | null;
      return info ? [{ ws, info }] : [];
    });
  }

  /** Sends each open socket the rows as its own viewer sees them. Never fails the write. */
  private async broadcast(req: DoRequest, rows: MessageRow[], type: "message" | "message_updated"): Promise<void> {
    const open = this.sockets();
    if (open.length === 0) return;
    try {
      const data = await loadRenderData(this.env, this.store, rows, { origin: req.origin, demo: req.demo });
      for (const { ws, info } of open) {
        for (const row of rows) {
          if (!canSee(row, info.viewerId)) continue;
          const event: ChatEvent = { type, message: toRecord(row, info.viewerId, data) };
          try {
            ws.send(JSON.stringify(event));
          } catch {
            // The socket is closing; the client reconnects.
          }
        }
      }
    } catch (e) {
      console.error("Chat broadcast failed", e instanceof Error ? e.message : "unknown");
    }
  }

  /**
   * Moves a person's avatar for everyone else who has the conversation open. Left out for anyone who can see nothing new
   * that was read: an event without a message would tell them that a secret one exists.
   */
  private tellRead(personId: string, at: number, before: number, root: MessageRow | null): void {
    const newest = new Map<string, number>();
    const newestFor = (viewerId: string): number => {
      const known = newest.get(viewerId);
      if (known !== undefined) return known;
      const row = root ? (this.store.replies(root.id, viewerId).at(-1) ?? root) : this.store.latestInChannel(viewerId);
      const time = row && canSee(row, viewerId) ? row.created_at : 0;
      newest.set(viewerId, time);
      return time;
    };
    const event: ChatEvent = { type: "read", personId, at: new Date(at).toISOString(), threadRootId: root?.id ?? null };
    const text = JSON.stringify(event);
    for (const { ws, info } of this.sockets()) {
      if (info.viewerId === personId || newestFor(info.viewerId) <= before) continue;
      try {
        ws.send(text);
      } catch {
        // Closing socket.
      }
    }
  }

  private async accept(request: Request): Promise<Response> {
    const viewerId = request.headers.get("x-viewer-id");
    if (!viewerId) return new Response("Missing viewer", { status: 400 });
    const origin = request.headers.get("x-origin") ?? new URL(request.url).origin;
    const demo = request.headers.get("x-demo") === "1";
    const person = (await loadChatPeople(createDb(this.env.DB), origin, [viewerId], demo)).get(viewerId) ?? null;
    const pair = new WebSocketPair();
    const client = pair[0];
    const server = pair[1];
    this.ctx.acceptWebSocket(server);
    server.serializeAttachment({ viewerId, origin, demo, person } satisfies SocketInfo);
    return new Response(null, { status: 101, webSocket: client });
  }

  /** The only thing a browser sends: `{ "type": "typing", "typing": true }`. Writes go through REST. */
  override async webSocketMessage(ws: WebSocket, message: string | ArrayBuffer): Promise<void> {
    if (typeof message !== "string" || message.length > 200) return;
    let parsed: { type?: unknown; typing?: unknown };
    try {
      parsed = JSON.parse(message) as { type?: unknown; typing?: unknown };
    } catch {
      return;
    }
    const me = ws.deserializeAttachment() as SocketInfo | null;
    if (!me?.person || parsed.type !== "typing" || typeof parsed.typing !== "boolean") return;
    const event: ChatEvent = { type: "typing", person: me.person, typing: parsed.typing };
    for (const { ws: other, info } of this.sockets()) {
      if (info.viewerId === me.viewerId) continue;
      try {
        other.send(JSON.stringify(event));
      } catch {
        // Closing socket.
      }
    }
  }

  override async webSocketClose(ws: WebSocket, code: number): Promise<void> {
    try {
      ws.close(code === 1005 || code === 1006 || code < 1000 ? 1000 : code);
    } catch {
      // Already closed.
    }
  }

  override async webSocketError(ws: WebSocket): Promise<void> {
    try {
      ws.close(1011);
    } catch {
      // Already closed.
    }
  }
}
