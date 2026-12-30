import { schema } from "@big-brain/db";
import { dhakaDayKey } from "@big-brain/shared";
import type { ActivityKind } from "@big-brain/types";
import { people, projectSeeds } from "@big-brain/api-client/mock/fixtures";
import { PROJECT_EXTRAS } from "@big-brain/api-client/modules/projects-seed";
import { seedRows, type ModuleSeed } from "../../seed/types";
import { POSITION_STEP, dateWords, roleWord } from "./util";

type Row<T extends { $inferInsert: unknown }> = T["$inferInsert"];

const nameOf = (id: string): string => {
  const p = people.find((x) => x.id === id);
  if (!p) throw new Error(`Unknown person ${id}`);
  return p.name;
};

/**
 * Demo data for the projects module, ported from the api-client mock (same ids,
 * names, cards and history), with times relative to the fixtures' "now".
 */
export const seed: ModuleSeed = async (ctx) => {
  const hours = (h: number) => ctx.fixtureNow + h * 3_600_000;
  const dayFromNow = (days: number) => dhakaDayKey(hours(days * 24));

  const out = {
    projects: [] as Row<typeof schema.projects>[],
    members: [] as Row<typeof schema.projectMembers>[],
    boards: [] as Row<typeof schema.boards>[],
    lists: [] as Row<typeof schema.lists>[],
    labels: [] as Row<typeof schema.labels>[],
    cards: [] as Row<typeof schema.cards>[],
    assignees: [] as Row<typeof schema.cardAssignees>[],
    cardLabels: [] as Row<typeof schema.cardLabels>[],
    checklist: [] as Row<typeof schema.checklistItems>[],
    projectFiles: [] as Row<typeof schema.projectFiles>[],
    attachments: [] as Row<typeof schema.cardAttachments>[],
    comments: [] as Row<typeof schema.cardComments>[],
    watchers: [] as Row<typeof schema.cardWatchers>[],
    history: [] as Row<typeof schema.cardHistory>[],
  };
  let n = 0;
  const id = (prefix: string) => `${prefix}_s${(n += 1).toString(36)}`;

  for (const base of projectSeeds) {
    const extra = PROJECT_EXTRAS[base.id];
    if (!extra) continue;
    const slug = base.id.slice(4);
    const createdAt = hours(-extra.createdHoursAgo);
    const memberIds = [...base.memberIds, ...(extra.extraMemberIds ?? [])];
    const archived = "archived" in base && base.archived === true;
    const archivedAt = archived ? hours(-24 * 45) : null;
    const creator = people.find((p) => p.id === base.leadId)?.level !== "member" ? base.leadId : "usr_rafi";
    const roleOf = (personId: string) => (personId === base.leadId ? "lead" : personId === extra.overseerId ? "overseer" : "member") as "lead" | "overseer" | "member";
    const event = (kind: ActivityKind, actorId: string, summary: string, at: number, cardId: string | null = null) =>
      out.history.push({ id: id("evt"), projectId: base.id, cardId, actorId, kind, summary, at });

    const nextNumber = Math.max(...extra.cards.map((c) => c.n)) + 1;
    const project: Row<typeof schema.projects> = {
      id: base.id,
      name: base.name,
      key: extra.key,
      description: extra.description,
      entityScope: base.entityId,
      status: archived ? "archived" : "active",
      nextCardNumber: nextNumber,
      createdAt,
      updatedAt: createdAt,
      createdBy: creator,
      archivedAt,
      archivedBy: archived ? "usr_tanvir" : null,
    };
    out.projects.push(project);
    memberIds.forEach((personId, i) => {
      const addedAt = hours(-extra.createdHoursAgo + i);
      out.members.push({ projectId: base.id, userId: personId, projectRole: roleOf(personId), addedBy: creator, addedAt });
    });

    event("project_created", creator, `created the project ${base.name}`, createdAt);
    memberIds.forEach((personId, i) => {
      if (personId === creator) return;
      event("member_added", creator, `added ${nameOf(personId)} as ${roleWord(roleOf(personId))}`, hours(-extra.createdHoursAgo + i));
    });
    if (archivedAt !== null) event("project_archived", "usr_tanvir", "archived the project", archivedAt);

    const boardId = `brd_${slug}`;
    out.boards.push({ id: boardId, projectId: base.id, name: "Main board", position: POSITION_STEP, createdAt });
    extra.labels.forEach((l) => out.labels.push({ id: `lbl_${slug}_${l.key}`, boardId, name: l.name, colorHex: l.color }));
    const lanes = extra.lanes.map((l, i) => ({ id: `lane_${slug}_${i}`, name: l.name, done: l.done ?? false }));
    extra.lanes.forEach((l, i) =>
      out.lists.push({ id: lanes[i]!.id, boardId, name: l.name, position: (i + 1) * POSITION_STEP, wipLimit: l.wipLimit ?? null, isDone: l.done ?? false, createdAt }),
    );

    const counts = new Map<string, number>();
    for (const c of extra.cards) {
      const lane = lanes[c.lane]!;
      const index = counts.get(lane.id) ?? 0;
      counts.set(lane.id, index + 1);
      const by = c.by ?? base.leadId;
      const created = hours(-(c.created ?? 24 * 10));
      const cardId = `crd_${extra.key.toLowerCase()}${c.n}`;
      const assigneeIds = c.who ?? [];
      const dueOn = c.due === undefined ? null : dayFromNow(c.due);
      let updatedAt = created;
      let completedAt: number | null = null;
      let completedBy: string | null = null;

      const ev = (kind: ActivityKind, actorId: string, summary: string, at: number) => event(kind, actorId, summary, at, cardId);
      ev("card_created", by, `added this card to ${lanes[0]!.name}`, created);
      if (assigneeIds.length > 0) ev("card_assigned", by, `assigned ${assigneeIds.map(nameOf).join(" and ")}`, created + 0.1 * 3_600_000);
      if (dueOn) ev("card_dates", by, `set the due date to ${dateWords(dueOn)}`, created + 0.2 * 3_600_000);
      if (c.lane > 0) {
        const at = created + Math.min((c.created ?? 240) * 0.6, 72) * 3_600_000;
        ev("card_moved", assigneeIds[0] ?? by, `moved this card from ${lanes[0]!.name} to ${lane.name}`, at);
        updatedAt = at;
        if (lane.done) {
          completedAt = at;
          completedBy = assigneeIds[0] ?? by;
        }
      }
      const attachments = (c.files ?? []).map(([name, kb, mimeType, who, ago]) => ({ id: id("att"), name, sizeBytes: kb * 1024, mimeType, uploadedBy: who, uploadedAt: hours(-ago) }));
      for (const a of attachments) ev("attachment_added", a.uploadedBy, `attached ${a.name}`, a.uploadedAt);
      const comments = (c.comments ?? []).map(([who, ago, text]) => ({ id: id("cmt"), authorId: who, body: text, createdAt: hours(-ago) }));
      for (const m of comments) ev("comment_added", m.authorId, "commented on this card", m.createdAt);
      const checks = (c.check ?? []).map(([text, done], i) => ({
        id: id("chk"),
        text,
        done,
        doneBy: done ? (c.who?.[0] ?? by) : null,
        doneAt: done ? hours(-(c.created ?? 240) / 2 + i) : null,
        position: (i + 1) * POSITION_STEP,
      }));
      for (const item of checks) if (item.done && item.doneAt !== null) ev("checklist", item.doneBy ?? by, `completed ${item.text}`, item.doneAt);

      out.cards.push({
        id: cardId,
        projectId: base.id,
        boardId,
        listId: lane.id,
        reference: `${extra.key}-${c.n}`,
        number: c.n,
        title: c.title,
        description: c.desc ?? "",
        position: (index + 1) * POSITION_STEP,
        startOn: c.start === undefined ? null : dayFromNow(c.start),
        dueOn,
        completedAt,
        completedBy,
        createdBy: by,
        createdAt: created,
        updatedAt,
        archivedAt: null,
        archivedBy: null,
      });
      for (const userId of assigneeIds) out.assignees.push({ cardId, userId, assignedBy: by });
      for (const key of c.labels ?? []) out.cardLabels.push({ cardId, labelId: `lbl_${slug}_${key}` });
      for (const userId of c.watch ?? []) out.watchers.push({ cardId, userId });
      for (const a of attachments) {
        // Each seeded attachment is a project file of its own (named after it, so the other seed ids stay put).
        const projectFileId = `pfl_${a.id.slice(4)}`;
        out.projectFiles.push({ id: projectFileId, projectId: base.id, fileId: null, name: a.name, sizeBytes: a.sizeBytes, mimeType: a.mimeType, uploadedBy: a.uploadedBy, uploadedAt: a.uploadedAt, deletedAt: null, deletedBy: null });
        out.attachments.push({ ...a, cardId, projectFileId, fileId: null });
      }
      for (const m of comments) out.comments.push({ ...m, cardId });
      for (const item of checks) out.checklist.push({ id: item.id, cardId, text: item.text, doneAt: item.doneAt, doneBy: item.doneBy, position: item.position, createdAt: created });
    }
    project.updatedAt = out.history.filter((e) => e.projectId === base.id).reduce((a, e) => Math.max(a, e.at), createdAt);
  }

  return [
    seedRows(schema.projects, out.projects),
    seedRows(schema.projectMembers, out.members),
    seedRows(schema.boards, out.boards),
    seedRows(schema.lists, out.lists),
    seedRows(schema.labels, out.labels),
    seedRows(schema.cards, out.cards),
    seedRows(schema.cardAssignees, out.assignees),
    seedRows(schema.cardLabels, out.cardLabels),
    seedRows(schema.cardWatchers, out.watchers),
    seedRows(schema.checklistItems, out.checklist),
    seedRows(schema.projectFiles, out.projectFiles),
    seedRows(schema.cardAttachments, out.attachments),
    seedRows(schema.cardComments, out.comments),
    seedRows(schema.cardHistory, out.history),
  ];
};
