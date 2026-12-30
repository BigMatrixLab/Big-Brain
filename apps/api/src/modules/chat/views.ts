import { schema } from "@big-brain/db";
import type { ChannelDetail, ChannelGroups, ChannelSummary, ChatCategory, ChatPerson, ChatReadPosition } from "@big-brain/types";
import { and, count, eq, inArray, isNull } from "drizzle-orm";
import type { Context } from "hono";
import type { AppEnv } from "../../env";
import { apiOrigin } from "../../common/people";
import { isAdmin } from "../../common/permissions";
import type { Viewer } from "../../common/session";
import { canArchiveConversation, canDeleteConversation, postRestrictionFor, type ConversationRow, type MemberRow } from "./access";
import { textCategoryOf } from "./categories";
import { isDemo } from "./do-client";
import { chunk } from "./ids";
import { loadChatPeople } from "./people";

/** Turns D1 rows into what the sidebar and the conversation header show. */

export interface ConvEntry {
  conv: ConversationRow;
  member: MemberRow | null;
}

const iso = (ms: number | null): string | null => (ms === null ? null : new Date(ms).toISOString());
const byName = (a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name);

export async function buildSummaries(c: Context<AppEnv>, viewer: Viewer, entries: ConvEntry[]): Promise<ChannelSummary[]> {
  const db = c.var.db;
  const demo = isDemo(c.env);
  const dmIds = entries.filter((e) => e.conv.kind === "dm").map((e) => e.conv.id);
  const listedIds = entries.filter((e) => e.conv.kind === "project" || e.conv.kind === "private").map((e) => e.conv.id);
  const hasCompany = entries.some((e) => e.conv.kind === "company");

  const dmMembers = new Map<string, string[]>();
  for (const part of chunk(dmIds)) {
    const rows = await db
      .select({ conversationId: schema.conversationMembers.conversationId, userId: schema.conversationMembers.userId })
      .from(schema.conversationMembers)
      .where(and(inArray(schema.conversationMembers.conversationId, part), isNull(schema.conversationMembers.leftAt)))
      .all();
    for (const r of rows) dmMembers.set(r.conversationId, [...(dmMembers.get(r.conversationId) ?? []), r.userId]);
  }

  const counts = new Map<string, number>();
  for (const part of chunk(listedIds)) {
    const rows = await db
      .select({ id: schema.conversationMembers.conversationId, n: count() })
      .from(schema.conversationMembers)
      .where(and(inArray(schema.conversationMembers.conversationId, part), isNull(schema.conversationMembers.leftAt)))
      .groupBy(schema.conversationMembers.conversationId)
      .all();
    for (const r of rows) counts.set(r.id, r.n);
  }

  let activeTotal = 0;
  const entityTotals = new Map<string, number>();
  if (hasCompany) {
    activeTotal = (await db.select({ n: count() }).from(schema.users).where(eq(schema.users.status, "active")).get())?.n ?? 0;
    const rows = await db
      .select({ entityId: schema.userEntities.entityId, n: count() })
      .from(schema.userEntities)
      .innerJoin(schema.users, eq(schema.users.id, schema.userEntities.userId))
      .where(eq(schema.users.status, "active"))
      .groupBy(schema.userEntities.entityId)
      .all();
    for (const r of rows) entityTotals.set(r.entityId, r.n);
  }

  const otherIds = [...new Set([...dmMembers.values()].flat().filter((id) => id !== viewer.id))];
  const people = await loadChatPeople(db, apiOrigin(c), otherIds, demo);

  return entries.map(({ conv, member }) => {
    const restriction = postRestrictionFor(conv, viewer);
    const others: ChatPerson[] =
      conv.kind === "dm"
        ? (dmMembers.get(conv.id) ?? [])
            .filter((id) => id !== viewer.id)
            .flatMap((id) => people.get(id) ?? [])
            .sort(byName)
        : [];
    const memberCount =
      conv.kind === "dm" ? (dmMembers.get(conv.id)?.length ?? 0) : conv.kind === "company" ? (conv.entityId ? (entityTotals.get(conv.entityId) ?? 0) : activeTotal) : (counts.get(conv.id) ?? 0);
    return {
      id: conv.id,
      kind: conv.kind,
      name: conv.kind === "dm" ? others.map((p) => p.name).join(", ") || viewer.name : conv.name,
      topic: conv.topic,
      projectId: conv.projectId,
      entityId: conv.entityId as ChannelSummary["entityId"],
      people: others,
      memberCount,
      unreadCount: member?.unreadCount ?? 0,
      mentioned: member?.mentioned ?? false,
      muted: member?.muted ?? false,
      notifyLevel: member?.notifyLevel ?? "mentions",
      archived: conv.archivedAt !== null,
      canArchive: canArchiveConversation(conv, viewer),
      canDelete: canDeleteConversation(conv, viewer),
      canPost: restriction === null,
      postRestriction: restriction,
      lastMessageAt: iso(conv.lastMessageAt),
      categoryId: textCategoryOf(conv),
      position: conv.position,
    };
  });
}

/** The conversation's people: its member rows, or everyone (in the entity) for a company channel. */
export async function conversationMembers(c: Context<AppEnv>, conv: ConversationRow): Promise<ChatPerson[]> {
  const db = c.var.db;
  let ids: string[];
  if (conv.kind === "company") {
    const rows = conv.entityId
      ? await db
          .select({ id: schema.users.id })
          .from(schema.users)
          .innerJoin(schema.userEntities, eq(schema.userEntities.userId, schema.users.id))
          .where(and(eq(schema.users.status, "active"), eq(schema.userEntities.entityId, conv.entityId)))
          .all()
      : await db.select({ id: schema.users.id }).from(schema.users).where(eq(schema.users.status, "active")).all();
    ids = rows.map((r) => r.id);
  } else {
    const rows = await db
      .select({ id: schema.conversationMembers.userId })
      .from(schema.conversationMembers)
      .where(and(eq(schema.conversationMembers.conversationId, conv.id), isNull(schema.conversationMembers.leftAt)))
      .all();
    ids = rows.map((r) => r.id);
  }
  return [...(await loadChatPeople(db, apiOrigin(c), ids, isDemo(c.env))).values()].sort(byName);
}

export function toDetail(summary: ChannelSummary, members: ChatPerson[], pinnedCount: number, member: MemberRow | null, reads: ChatReadPosition[]): ChannelDetail {
  return {
    ...summary,
    members,
    pinnedCount,
    lastReadAt: iso(member?.lastReadAt ?? null),
    clearClutter: member?.clearClutter ?? false,
    reads,
  };
}

/** The sidebar's four groups, sorted as the mock does. */
export function groupChannels(list: ChannelSummary[], viewer: Pick<Viewer, "level">, categories: ChatCategory[] = []): ChannelGroups {
  const byRecent = (a: ChannelSummary, b: ChannelSummary) => (b.lastMessageAt ?? "").localeCompare(a.lastMessageAt ?? "");
  // Archived channels go last in their group; the sidebar hides them until "Show archived".
  const activeFirst = (kind: ChannelSummary["kind"]) => {
    const group = list.filter((s) => s.kind === kind);
    return [...group.filter((s) => !s.archived).sort(byName), ...group.filter((s) => s.archived).sort(byName)];
  };
  return {
    projects: activeFirst("project"),
    company: activeFirst("company"),
    private: activeFirst("private"),
    direct: list.filter((s) => s.kind === "dm").sort(byRecent),
    canCreateChannel: isAdmin(viewer),
    categories,
    canManageCategories: isAdmin(viewer),
  };
}
