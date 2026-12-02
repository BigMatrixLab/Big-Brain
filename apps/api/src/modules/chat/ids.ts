import { randomBytes } from "../../lib/crypto";

const ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";

/** A ULID: 10 characters of time then 16 random ones, so ids sort by time. */
export function ulid(now = Date.now(), random: Uint8Array = randomBytes(16)): string {
  let time = "";
  let t = now;
  for (let i = 0; i < 10; i++) {
    time = ALPHABET.charAt(t % 32) + time;
    t = Math.floor(t / 32);
  }
  let rand = "";
  for (let i = 0; i < 16; i++) rand += ALPHABET.charAt((random[i] ?? 0) % 32);
  return time + rand;
}

/** Message id: "<conversationId>.<ulid>", so /v1/messages/:id reaches the right Durable Object. */
export function newMessageId(conversationId: string, now = Date.now()): string {
  return `${conversationId}.${ulid(now)}`;
}

/** The conversation a message id belongs to, or null when the id is malformed. */
export function conversationOfMessage(messageId: string): string | null {
  const dot = messageId.indexOf(".");
  return dot > 0 && dot < messageId.length - 1 ? messageId.slice(0, dot) : null;
}

/** Splits a list for D1's limit of 100 bound parameters per query. */
export function chunk<T>(items: readonly T[], size = 90): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}

/** Conversation id of a project's channel: "prj_scriptor" -> "ch_scriptor". */
export function projectConversationId(projectId: string): string {
  return `ch_${projectId.replace(/^prj_/, "")}`;
}
