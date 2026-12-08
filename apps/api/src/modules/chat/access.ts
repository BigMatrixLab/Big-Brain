import { schema, type Db } from "@big-brain/db";
import { and, eq, isNull } from "drizzle-orm";
import type { Context } from "hono";
import type { AppEnv } from "../../env";
import { forbidden, notFound } from "../../common/errors";
import { isAdmin, isSuperadmin } from "../../common/permissions";
import type { Viewer } from "../../common/session";
import { conversationOfMessage } from "./ids";

/*
 * Who may read and post in a conversation (docs/07-api, "Chat"; decision 0002):
 *  - project channels: their members, plus Admins and Superadmins
 *  - company channels: everyone; post_level "admin" channels only Admins and Superadmins post
 *  - private channels and DMs: their members only. Superadmins get nothing extra
 *    here; they use the audited export.
 * Project channel members are the conversation_members rows, which the projects
 * module keeps in line with the project (projectConversationMemberItems).
 */

export type ConversationRow = typeof schema.conversations.$inferSelect;
export type MemberRow = typeof schema.conversationMembers.$inferSelect;

export interface ConversationAccess {
  conv: ConversationRow;
  /** The viewer's own row (null when they never opened a company channel, or are an Admin outside a project). */
  member: MemberRow | null;
  canPost: boolean;
  postRestriction: string | null;
}

export async function findConversation(db: Db, id: string): Promise<ConversationRow | undefined> {
  // A deleted channel is gone: every route that loads a conversation answers not found.
  return db.select().from(schema.conversations).where(and(eq(schema.conversations.id, id), isNull(schema.conversations.deletedAt))).get();
}

export async function findMember(db: Db, conversationId: string, userId: string): Promise<MemberRow | null> {
  const row = await db
    .select()
    .from(schema.conversationMembers)
    .where(and(eq(schema.conversationMembers.conversationId, conversationId), eq(schema.conversationMembers.userId, userId), isNull(schema.conversationMembers.leftAt)))
    .get();
  return row ?? null;
}

export function canRead(conv: Pick<ConversationRow, "kind">, member: MemberRow | null, viewer: Pick<Viewer, "level">): boolean {
  if (conv.kind === "dm" || conv.kind === "private") return member !== null;
  if (conv.kind === "project") return member !== null || isAdmin(viewer);
  return true;
}

export function postRestrictionFor(conv: Pick<ConversationRow, "archivedAt" | "postLevel" | "name">, viewer: Pick<Viewer, "level">): string | null {
  if (conv.archivedAt !== null) return "This channel is archived. You can read it, but not post.";
  if (conv.postLevel === "admin" && !isAdmin(viewer)) return `Only Admins and Superadmins post in #${conv.name}.`;
  return null;
}

/**
 * Superadmins archive and restore company, private and project channels (for private
 * ones, only those they can read: they get no extra view of them). A project's channel
 * is also archived and restored with its project. DMs are never archived.
 */
export function canArchiveConversation(conv: Pick<ConversationRow, "kind">, viewer: Pick<Viewer, "level">): boolean {
  return isSuperadmin(viewer) && conv.kind !== "dm";
}

/** Superadmins delete company and private channels they can read. Project channels go with their project; DMs never. */
export function canDeleteConversation(conv: Pick<ConversationRow, "kind">, viewer: Pick<Viewer, "level">): boolean {
  return isSuperadmin(viewer) && (conv.kind === "company" || conv.kind === "private");
}

export function describeAccess(conv: ConversationRow, member: MemberRow | null, viewer: Viewer): ConversationAccess {
  const postRestriction = postRestrictionFor(conv, viewer);
  return { conv, member, canPost: postRestriction === null, postRestriction };
}

/** Loads the conversation and checks the viewer may read it: not_found, or forbidden for a stranger. */
export async function requireAccess(c: Context<AppEnv>, viewer: Viewer, conversationId: string): Promise<ConversationAccess> {
  const db = c.var.db;
  const conv = await findConversation(db, conversationId);
  if (!conv) notFound("That conversation");
  const member = await findMember(db, conversationId, viewer.id);
  if (!canRead(conv, member, viewer)) forbidden("You are not a member of this conversation.");
  return describeAccess(conv, member, viewer);
}

/** For /v1/messages/:id routes: the message id starts with its conversation id. */
export async function requireMessageAccess(c: Context<AppEnv>, viewer: Viewer, messageId: string): Promise<ConversationAccess> {
  const conversationId = conversationOfMessage(messageId);
  if (!conversationId) notFound("That message");
  return requireAccess(c, viewer, conversationId);
}
