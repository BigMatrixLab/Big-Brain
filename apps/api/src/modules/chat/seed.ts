import { schema } from "@big-brain/db";
import { CHANNEL_SEEDS, LAST_READ_SEEDS, MESSAGE_SEEDS } from "@big-brain/api-client/modules/chat";
import { FIXTURE_NOW, hoursFromNow, people, projectSeeds } from "@big-brain/api-client/mock/fixtures";
import { seedRows, type ModuleSeed } from "../../seed/types";
import { dmKeyOf } from "./dm";
import { parseMentions } from "./text";

/*
 * Demo data for the chat module, from the api-client mock fixtures: the same
 * conversation ids, members, last-read positions and mute as the mock. The messages
 * themselves are not here: each conversation's Durable Object loads its own history
 * from the same fixtures when it first starts empty and SEED_DEMO=1.
 */

const CREATED_AT = Date.parse("2025-03-02T04:00:00Z");
const MUTED = new Set(["usr_farhan:ch_random"]);

export const seed: ModuleSeed = async () => {
  const active = people.filter((p) => p.status === "active");
  const fixtureNow = Date.parse(FIXTURE_NOW);
  const lastRead = new Map(LAST_READ_SEEDS.map(([user, channel, hours]) => [`${user}:${channel}`, Date.parse(hoursFromNow(hours))] as const));

  const conversations: (typeof schema.conversations.$inferInsert)[] = [];
  const members: (typeof schema.conversationMembers.$inferInsert)[] = [];

  for (const c of CHANNEL_SEEDS) {
    const memberIds =
      c.memberIds ??
      (c.kind === "project"
        ? [...(projectSeeds.find((p) => p.id === c.projectId)?.memberIds ?? [])]
        : active.filter((p) => !c.entityId || p.entityIds.includes(c.entityId)).map((p) => p.id));

    // What the channel list shows: roots only (thread replies are not in the channel), system lines included.
    const roots = (MESSAGE_SEEDS[c.id] ?? []).map(([authorId, hours, text, extra]) => ({
      authorId,
      at: Date.parse(hoursFromNow(hours)),
      text,
      system: Boolean(extra?.system),
    }));
    const lastMessageAt = roots.reduce<number | null>((max, r) => (max === null || r.at > max ? r.at : max), null);

    conversations.push({
      id: c.id,
      kind: c.kind,
      projectId: c.projectId,
      entityId: c.entityId,
      name: c.kind === "dm" ? "" : c.name,
      topic: c.topic,
      postLevel: c.postLevel === "member" ? "member" : "admin",
      dmKey: c.kind === "dm" ? dmKeyOf(memberIds) : null,
      lastMessageAt,
      createdBy: null,
      createdAt: CREATED_AT,
      archivedAt: c.archived ? Date.parse(hoursFromNow(-1100)) : null,
      archivedBy: null,
    });

    for (const userId of memberIds) {
      const readAt = lastRead.get(`${userId}:${c.id}`) ?? fixtureNow;
      let unreadCount = 0;
      let mentioned = false;
      for (const r of roots) {
        if (r.system || r.authorId === userId || r.at <= readAt) continue;
        unreadCount += 1;
        const parsed = parseMentions(r.text, active);
        if (parsed.everyone || parsed.ids.includes(userId)) mentioned = true;
      }
      members.push({
        conversationId: c.id,
        userId,
        lastReadMessageId: null,
        lastReadAt: readAt,
        seenAt: readAt,
        unreadCount,
        mentioned,
        muted: MUTED.has(`${userId}:${c.id}`),
        clearClutter: false,
        joinedAt: CREATED_AT,
        leftAt: null,
      });
    }
  }
  return [seedRows(schema.conversations, conversations), seedRows(schema.conversationMembers, members)];
};
