import { schema } from "@big-brain/db";
import { memberAddBody, memberRoleBody, projectCreateBody, projectListQuery, projectUpdateBody } from "@big-brain/validation";
import { and, asc, desc, eq, inArray, isNull, ne, or, sql } from "drizzle-orm";
import type { BatchItem } from "drizzle-orm/batch";
import { Hono, type Context } from "hono";
import { conflict, invalid, notFound } from "../../common/errors";
import { isAdmin } from "../../common/permissions";
import { loadPersonRefs, refOrPlaceholder } from "../../common/people";
import { activityItems as recordActivity } from "../../common/activity";
import { kickDispatcher } from "../../common/notify";
import { requireLevel } from "../../common/session";
import { parseBody, parseQuery } from "../../common/validate";
import type { AppEnv } from "../../env";
import { newId } from "../../lib/ids";
import { projectConversationArchiveItem, projectConversationItems, projectConversationMemberItems } from "../chat/service";
import { NEW_PROJECT_LABELS, NEW_PROJECT_LANES } from "./constants";
import { ctx } from "./context";
import { activityItems, type ActivityDraft } from "./history";
import { assertManage, projectAccess, userStatuses } from "./service";
import { chunks, entityWords, idsToScope, POSITION_STEP, projectKey, roleWord, runBatch } from "./util";
import { eventViews, loadMembers, projectView, projectViews } from "./views";

export const routes = new Hono<AppEnv>();

async function nameTaken(db: ReturnType<typeof ctx>["db"], name: string, exceptId?: string): Promise<boolean> {
  const where = exceptId
    ? and(sql`lower(${schema.projects.name}) = ${name.toLowerCase()}`, ne(schema.projects.id, exceptId))
    : sql`lower(${schema.projects.name}) = ${name.toLowerCase()}`;
  return Boolean(await db.select({ id: schema.projects.id }).from(schema.projects).where(where).get());
}

routes.get("/v1/projects", async (c) => {
  const { db, viewer, origin } = ctx(c);
  const q = parseQuery(c, projectListQuery);
  const status = q.status ?? "active";
  const filters = [];
  if (status !== "all") filters.push(eq(schema.projects.status, status));
  if (q.entity && q.entity !== "all") filters.push(or(eq(schema.projects.entityScope, q.entity), eq(schema.projects.entityScope, "both"))!);
  const search = (q.q ?? "").trim().toLowerCase();
  if (search) {
    filters.push(sql`lower(${schema.projects.name} || ' ' || ${schema.projects.key} || ' ' || ${schema.projects.description}) like ${`%${search.replace(/[%_\\]/g, "\\$&")}%`} escape '\\'`);
  }
  if (!isAdmin(viewer)) {
    filters.push(
      inArray(
        schema.projects.id,
        db
          .select({ id: schema.projectMembers.projectId })
          .from(schema.projectMembers)
          .where(and(eq(schema.projectMembers.userId, viewer.id), isNull(schema.projectMembers.removedAt))),
      ),
    );
  }
  const rows = await db.select().from(schema.projects).where(and(...filters)).orderBy(desc(schema.projects.updatedAt)).all();
  return c.json({ items: await projectViews(db, origin, viewer, rows), nextCursor: null });
});

routes.post("/v1/projects", async (c) => {
  const viewer = requireLevel(c, "admin", "Only Admins and Superadmins can create projects.");
  const { db, origin } = ctx(c);
  const body = await parseBody(c, projectCreateBody);
  if (await nameTaken(db, body.name)) conflict(`A project called ${body.name} already exists. Choose another name.`);
  const overseerId = viewer.id === body.leadId ? (body.memberIds.find((m) => m !== body.leadId) ?? null) : viewer.id;
  if (!overseerId) invalid("Add one more member to be the Overseer. The Lead and the Overseer must be different people.");
  const memberIds = [...new Set([body.leadId, overseerId, ...body.memberIds])];
  const people = await userStatuses(db, memberIds);
  for (const id of memberIds) {
    const p = people.get(id);
    if (!p) notFound(id === body.leadId ? "That lead" : "That person");
    if (p.status === "deactivated") invalid(`${p.name} is deactivated and cannot join projects.`);
  }
  const keys = (await db.select({ key: schema.projects.key }).from(schema.projects).all()).map((r) => r.key);
  const now = Date.now();
  const projectId = newId("prj", now);
  const boardId = newId("brd", now);
  const scope = idsToScope(body.entityIds);
  const items: BatchItem<"sqlite">[] = [
    db.insert(schema.projects).values({
      id: projectId,
      name: body.name,
      key: projectKey(body.name, keys),
      description: body.description ?? "",
      entityScope: scope,
      status: "active",
      nextCardNumber: 1,
      createdAt: now,
      updatedAt: now,
      createdBy: viewer.id,
    }),
  ];
  const memberRows = memberIds.map((userId) => ({
    projectId,
    userId,
    projectRole: userId === body.leadId ? ("lead" as const) : userId === overseerId ? ("overseer" as const) : ("member" as const),
    addedBy: viewer.id,
    addedAt: now,
  }));
  for (const part of chunks(memberRows, 10)) items.push(db.insert(schema.projectMembers).values(part));
  items.push(db.insert(schema.boards).values({ id: boardId, projectId, name: "Main board", position: POSITION_STEP, createdAt: now }));
  items.push(
    db.insert(schema.lists).values(
      NEW_PROJECT_LANES.map((l, i) => ({ id: newId("lst", now), boardId, name: l.name, position: (i + 1) * POSITION_STEP, wipLimit: l.wipLimit ?? null, isDone: l.done ?? false, createdAt: now })),
    ),
  );
  items.push(db.insert(schema.labels).values(NEW_PROJECT_LABELS.map((l) => ({ id: newId("lbl", now), boardId, name: l.name, colorHex: l.color }))));
  items.push(...activityItems(db, { projectId, actorId: viewer.id, now, events: [{ kind: "project_created", summary: `created the project ${body.name}` }] }));
  items.push(...projectConversationItems(db, { projectId, name: body.name, entityId: scope === "both" ? null : scope, memberIds, createdBy: viewer.id, now }));
  items.push(...(await recordActivity(db, c.env, { event: "projects.project_created", actorId: viewer.id, text: `created the project ${body.name}`, place: body.name, link: `/projects/view/?id=${projectId}`, at: now })));
  await runBatch(db, items);
  kickDispatcher(c.env, c.executionCtx);
  return c.json(await projectView(db, origin, viewer, projectId), 201);
});

routes.get("/v1/projects/:id", async (c) => {
  const { db, viewer, origin } = ctx(c);
  const access = await projectAccess(db, viewer, c.req.param("id"));
  return c.json(await projectView(db, origin, viewer, access.projectId));
});

routes.patch("/v1/projects/:id", async (c) => {
  const { db, viewer, origin } = ctx(c);
  const access = await projectAccess(db, viewer, c.req.param("id"));
  assertManage(access);
  if (access.archived) conflict("This project is archived. Restore it to change its settings.");
  const body = await parseBody(c, projectUpdateBody);
  const project = (await db.select().from(schema.projects).where(eq(schema.projects.id, access.projectId)).get())!;
  const set: Partial<typeof schema.projects.$inferInsert> = {};
  const events: ActivityDraft[] = [];
  if (body.name !== undefined && body.name !== project.name) {
    if (await nameTaken(db, body.name, project.id)) conflict(`A project called ${body.name} already exists. Choose another name.`);
    set.name = body.name;
    events.push({ kind: "project_updated", summary: `renamed the project to ${body.name}` });
  }
  if (body.description !== undefined && body.description !== project.description) {
    set.description = body.description;
    events.push({ kind: "project_updated", summary: "updated the description" });
  }
  if (body.entityIds !== undefined) {
    const scope = idsToScope(body.entityIds);
    if (scope !== project.entityScope) {
      set.entityScope = scope;
      events.push({ kind: "project_updated", summary: `tagged the project ${entityWords(body.entityIds)}` });
    }
  }
  if (events.length > 0) {
    const now = Date.now();
    await runBatch(db, [db.update(schema.projects).set({ ...set, updatedAt: now }).where(eq(schema.projects.id, project.id)), ...activityItems(db, { projectId: project.id, actorId: viewer.id, now, events })]);
  }
  return c.json(await projectView(db, origin, viewer, project.id));
});

async function setArchived(c: Context<AppEnv>, archived: boolean) {
  const { db, viewer, origin } = ctx(c);
  const access = await projectAccess(db, viewer, c.req.param("id") ?? "");
  assertManage(access);
  if (access.archived !== archived) {
    const now = Date.now();
    await runBatch(db, [
      db
        .update(schema.projects)
        .set({ status: archived ? "archived" : "active", archivedAt: archived ? now : null, archivedBy: archived ? viewer.id : null, updatedAt: now })
        .where(eq(schema.projects.id, access.projectId)),
      ...activityItems(db, {
        projectId: access.projectId,
        actorId: viewer.id,
        now,
        events: [{ kind: archived ? "project_archived" : "project_restored", summary: archived ? "archived the project" : "restored the project" }],
      }),
      projectConversationArchiveItem(db, { projectId: access.projectId, archived, by: viewer.id, now }),
      ...(archived
        ? await recordActivity(db, c.env, { event: "projects.project_archived", actorId: viewer.id, text: `archived the project ${access.name}`, place: access.name, link: `/projects/view/?id=${access.projectId}`, at: now })
        : []),
    ]);
    if (archived) kickDispatcher(c.env, c.executionCtx);
  }
  return c.json(await projectView(db, origin, viewer, access.projectId));
}

routes.post("/v1/projects/:id/archive", (c) => setArchived(c, true));
routes.post("/v1/projects/:id/restore", (c) => setArchived(c, false));

// ---------- Members ----------

routes.get("/v1/projects/:id/members", async (c) => {
  const { db, viewer, origin } = ctx(c);
  const access = await projectAccess(db, viewer, c.req.param("id"));
  const { byProject } = await loadMembers(db, origin, [access.projectId]);
  return c.json({ items: byProject.get(access.projectId) ?? [] });
});

function singleLeadOrOverseerGuard(role: "lead" | "overseer" | "member", members: { userId: string; projectRole: string }[]): void {
  if (role === "overseer") invalid("A project needs exactly one Overseer. Make someone else the Overseer first.");
  if (role === "lead" && members.filter((m) => m.projectRole === "lead").length === 1) invalid("A project needs at least one Lead. Make someone else a Lead first.");
}

async function activeMembers(db: ReturnType<typeof ctx>["db"], projectId: string) {
  return db
    .select()
    .from(schema.projectMembers)
    .where(and(eq(schema.projectMembers.projectId, projectId), isNull(schema.projectMembers.removedAt)))
    .orderBy(asc(schema.projectMembers.addedAt))
    .all();
}

routes.post("/v1/projects/:id/members", async (c) => {
  const { db, viewer, origin } = ctx(c);
  const access = await projectAccess(db, viewer, c.req.param("id"));
  assertManage(access);
  if (access.archived) conflict("This project is archived. Restore it to change its members.");
  const body = await parseBody(c, memberAddBody);
  const person = (await userStatuses(db, [body.personId])).get(body.personId);
  if (!person) notFound("That person");
  if (person.status === "deactivated") invalid(`${person.name} is deactivated and cannot join projects.`);
  const members = await activeMembers(db, access.projectId);
  if (members.some((m) => m.userId === body.personId)) conflict(`${person.name} is already a member of ${access.name}.`);
  const now = Date.now();
  const previous = await db
    .select({ userId: schema.projectMembers.userId })
    .from(schema.projectMembers)
    .where(and(eq(schema.projectMembers.projectId, access.projectId), eq(schema.projectMembers.userId, body.personId)))
    .get();
  const items: BatchItem<"sqlite">[] = [];
  if (body.role === "overseer") {
    items.push(
      db
        .update(schema.projectMembers)
        .set({ projectRole: "member" })
        .where(and(eq(schema.projectMembers.projectId, access.projectId), eq(schema.projectMembers.projectRole, "overseer"), isNull(schema.projectMembers.removedAt))),
    );
  }
  items.push(
    previous
      ? db
          .update(schema.projectMembers)
          .set({ projectRole: body.role, addedBy: viewer.id, addedAt: now, removedAt: null, removedBy: null })
          .where(and(eq(schema.projectMembers.projectId, access.projectId), eq(schema.projectMembers.userId, body.personId)))
      : db.insert(schema.projectMembers).values({ projectId: access.projectId, userId: body.personId, projectRole: body.role, addedBy: viewer.id, addedAt: now }),
  );
  items.push(...activityItems(db, { projectId: access.projectId, actorId: viewer.id, now, events: [{ kind: "member_added", summary: `added ${person.name} as ${roleWord(body.role)}` }] }));
  items.push(...(await projectConversationMemberItems(db, { projectId: access.projectId, memberIds: [...members.map((m) => m.userId), body.personId], now })));
  items.push(...(await recordActivity(db, c.env, { event: "projects.member_added", actorId: viewer.id, text: `added ${person.name} to ${access.name}`, place: access.name, link: `/projects/view/?id=${access.projectId}`, at: now })));
  await runBatch(db, items);
  kickDispatcher(c.env, c.executionCtx);
  return c.json(await projectView(db, origin, viewer, access.projectId), 201);
});

routes.patch("/v1/projects/:id/members/:personId", async (c) => {
  const { db, viewer, origin } = ctx(c);
  const access = await projectAccess(db, viewer, c.req.param("id"));
  assertManage(access);
  if (access.archived) conflict("This project is archived. Restore it to change its members.");
  const { role } = await parseBody(c, memberRoleBody);
  const personId = c.req.param("personId");
  const members = await activeMembers(db, access.projectId);
  const member = members.find((m) => m.userId === personId) ?? notFound("That member");
  if (member.projectRole !== role) {
    singleLeadOrOverseerGuard(member.projectRole, members);
    const now = Date.now();
    const name = (await userStatuses(db, [personId])).get(personId)?.name ?? "that person";
    const items: BatchItem<"sqlite">[] = [];
    if (role === "overseer") {
      items.push(
        db
          .update(schema.projectMembers)
          .set({ projectRole: "member" })
          .where(and(eq(schema.projectMembers.projectId, access.projectId), eq(schema.projectMembers.projectRole, "overseer"), isNull(schema.projectMembers.removedAt))),
      );
    }
    items.push(db.update(schema.projectMembers).set({ projectRole: role }).where(and(eq(schema.projectMembers.projectId, access.projectId), eq(schema.projectMembers.userId, personId))));
    items.push(...activityItems(db, { projectId: access.projectId, actorId: viewer.id, now, events: [{ kind: "member_role_changed", summary: `made ${name} ${roleWord(role)}` }] }));
    await runBatch(db, items);
  }
  return c.json(await projectView(db, origin, viewer, access.projectId));
});

routes.delete("/v1/projects/:id/members/:personId", async (c) => {
  const { db, viewer, origin } = ctx(c);
  const access = await projectAccess(db, viewer, c.req.param("id"));
  assertManage(access);
  if (access.archived) conflict("This project is archived. Restore it to change its members.");
  const personId = c.req.param("personId");
  const members = await activeMembers(db, access.projectId);
  const member = members.find((m) => m.userId === personId) ?? notFound("That member");
  singleLeadOrOverseerGuard(member.projectRole, members);
  const now = Date.now();
  const name = (await userStatuses(db, [personId])).get(personId)?.name ?? "that person";
  await runBatch(db, [
    db
      .update(schema.projectMembers)
      .set({ removedAt: now, removedBy: viewer.id })
      .where(and(eq(schema.projectMembers.projectId, access.projectId), eq(schema.projectMembers.userId, personId))),
    ...activityItems(db, { projectId: access.projectId, actorId: viewer.id, now, events: [{ kind: "member_removed", summary: `removed ${name} from the project` }] }),
    ...(await projectConversationMemberItems(db, { projectId: access.projectId, memberIds: members.filter((m) => m.userId !== personId).map((m) => m.userId), now })),
    ...(await recordActivity(db, c.env, { event: "projects.member_removed", actorId: viewer.id, text: `removed ${name} from ${access.name}`, place: access.name, link: `/projects/view/?id=${access.projectId}`, at: now })),
  ]);
  kickDispatcher(c.env, c.executionCtx);
  return c.json(await projectView(db, origin, viewer, access.projectId));
});

// ---------- Activity and files ----------

routes.get("/v1/projects/:id/activity", async (c) => {
  const { db, viewer, origin } = ctx(c);
  const access = await projectAccess(db, viewer, c.req.param("id"));
  const rows = await db
    .select({ h: schema.cardHistory, card: schema.cards })
    .from(schema.cardHistory)
    .leftJoin(schema.cards, eq(schema.cards.id, schema.cardHistory.cardId))
    .where(eq(schema.cardHistory.projectId, access.projectId))
    .orderBy(desc(schema.cardHistory.at), sql`${schema.cardHistory}.rowid desc`)
    .limit(100)
    .all();
  const refs = await loadPersonRefs(db, origin, rows.map((r) => r.h.actorId));
  const items = eventViews(
    rows.map((r) => ({ ...r.h, card: r.card ? { id: r.card.id, reference: r.card.reference, title: r.card.title, boardId: r.card.boardId } : null })),
    refs,
  );
  return c.json({ items, nextCursor: null });
});

routes.get("/v1/projects/:id/files", async (c) => {
  const { db, viewer, origin } = ctx(c);
  const access = await projectAccess(db, viewer, c.req.param("id"));
  const rows = await db
    .select({ a: schema.cardAttachments, card: schema.cards })
    .from(schema.cardAttachments)
    .innerJoin(schema.cards, eq(schema.cards.id, schema.cardAttachments.cardId))
    .where(and(eq(schema.cards.projectId, access.projectId), isNull(schema.cards.archivedAt), isNull(schema.cardAttachments.deletedAt)))
    .orderBy(desc(schema.cardAttachments.uploadedAt), sql`${schema.cardAttachments}.rowid desc`)
    .all();
  const refs = await loadPersonRefs(db, origin, rows.map((r) => r.a.uploadedBy));
  const items = rows.map((r) => ({
    id: r.a.id,
    name: r.a.name,
    sizeBytes: r.a.sizeBytes,
    mimeType: r.a.mimeType,
    uploadedBy: refOrPlaceholder(refs, r.a.uploadedBy),
    uploadedAt: new Date(r.a.uploadedAt).toISOString(),
    ...(r.a.fileId ? { fileId: r.a.fileId } : {}),
    card: { id: r.card.id, ref: r.card.reference, title: r.card.title, boardId: r.card.boardId },
  }));
  return c.json({ items, nextCursor: null });
});
