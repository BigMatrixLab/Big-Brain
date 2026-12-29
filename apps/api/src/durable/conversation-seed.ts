import { createDb } from "@big-brain/db";
import type { SeedExtra } from "@big-brain/api-client/modules/chat";
import type { Env } from "../env";
import { loadMentionCandidates } from "../modules/chat/people";
import { ulid } from "../modules/chat/ids";
import { BOT_ID, isEmojiOnly, parseMentions } from "../modules/chat/text";
import type { ConversationStore, MessageRow } from "./conversation-store";

/** Same ids and times as the mock fixtures. A fixed "random" part keeps seeded message ids stable. */
function seedId(conversationId: string, ms: number, n: number): string {
  const bytes = new Uint8Array(16);
  bytes[0] = (n >> 8) & 255;
  bytes[1] = n & 255;
  return `${conversationId}.${ulid(ms, bytes)}`;
}

/**
 * Fills an empty conversation with its demo history (SEED_DEMO=1): messages, threads,
 * reactions and pins from the api-client mock, with the mock's timestamps.
 */
export async function seedConversation(env: Env, store: ConversationStore, conversationId: string, tx: (fn: () => void) => void): Promise<void> {
  // Loaded only when demo data is wanted, so the mock never runs in normal use.
  const { MESSAGE_SEEDS } = await import("@big-brain/api-client/modules/chat");
  const { hoursFromNow } = await import("@big-brain/api-client/mock/fixtures");
  const seeds = MESSAGE_SEEDS[conversationId];
  if (!seeds) return;
  const candidates = await loadMentionCandidates(createDb(env.DB));
  let n = 0;
  const writes: (() => void)[] = [];

  const add = (authorId: string | null, hours: number, text: string, extra: SeedExtra, root: MessageRow | null): MessageRow => {
    n += 1;
    const createdAt = Date.parse(hoursFromNow(hours));
    const parsed = parseMentions(text, candidates);
    const bot = authorId === BOT_ID;
    const row: MessageRow = {
      id: seedId(conversationId, createdAt, n),
      author_id: authorId,
      client_id: null,
      kind: extra.system ? "system" : (extra.media?.kind ?? "text"),
      system_event: extra.system ?? null,
      body: text,
      mentions: JSON.stringify(parsed.ids),
      mentions_everyone: parsed.everyone ? 1 : 0,
      is_bot: bot ? 1 : 0,
      media: extra.media ? JSON.stringify(extra.media) : null,
      attachments: JSON.stringify((extra.attachments ?? []).map((a, i) => ({ ...a, id: `att_${conversationId}_${n}_${i}` }))),
      thread_root_id: root?.id ?? null,
      also_in_channel: 0,
      edited_at: extra.edited ? Date.parse(hoursFromNow(hours + 0.1)) : null,
      deleted_at: null,
      deleted_by: null,
      created_at: createdAt,
      audience: null,
      urgent: 0,
      reply_to_id: null,
    };
    writes.push(() => {
      store.insert(row, isEmojiOnly(text));
      let k = 0;
      for (const [emoji, userIds] of Object.entries(extra.reactions ?? {})) {
        for (const userId of userIds) store.insertReaction(row.id, userId, emoji, createdAt + 60_000 + (k += 1));
      }
      if (extra.pinned) store.setPinned(row.id, true, authorId ?? BOT_ID, createdAt + 120_000);
    });
    return row;
  };

  for (const [authorId, hours, text, extra = {}] of seeds) {
    const root = add(authorId, hours, text, extra, null);
    for (const [replyAuthor, replyHours, replyText] of extra.replies ?? []) add(replyAuthor, replyHours, replyText, {}, root);
  }
  tx(() => {
    for (const write of writes) write();
  });
}
