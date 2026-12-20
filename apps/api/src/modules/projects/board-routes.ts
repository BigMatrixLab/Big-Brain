import { schema, type Db } from "@big-brain/db";
import type { CardSummary, LaneCardsPage } from "@big-brain/types";
import { boardQuery, laneCardsQuery, listCreateBody, listMoveBody, listUpdateBody } from "@big-brain/validation";
import { and, eq, isNotNull, isNull, ne, sql } from "drizzle-orm";
import type { BatchItem } from "drizzle-orm/batch";
import { Hono } from "hono";
import { conflict, notFound } from "../../common/errors";
import { parseBody, parseQuery } from "../../common/validate";
import type { AppEnv } from "../../env";
import { newId } from "../../lib/ids";
import { ctx } from "./context";
import { activityItems, type ActivityDraft } from "./history";
import { assertEditable, projectAccess } from "./service";
import { place, placeId, POSITION_STEP, runBatch } from "./util";
import { boardLanes, boardView, cardSummaries, laneCardsPage, laneView, projectViews } from "./views";

export const routes = new Hono<AppEnv>();

type ListRow = typeof schema.lists.$inferSelect;

async function boardOr404(db: Db, boardId: string) {
  const board = await db.select().from(schema.boards).where(and(eq(schema.boards.id, boardId), isNull(schema.boards.archivedAt))).get();
  return board ?? notFound("That board");
}

async function listOr404(db: Db, listId: string): Promise<ListRow> {
  const list = await db.select().from(schema.lists).where(and(eq(schema.lists.id, listId), isNull(schema.lists.archivedAt))).get();
  return list ?? notFound("That lane");
}

/** Statement that spreads a board's lanes (except `exceptId`) into dense 1024 steps, keeping their order. */
function renumberLanes(db: Db, boardId: string, exceptId: string) {
  const l = schema.lists;
  return db
    .update(l)
    .set({
      position: sql`(select (count(*) + 1) * ${POSITION_STEP} from lists o
        where o.board_id = ${l.boardId} and o.archived_at is null and o.id != ${exceptId}
        and (o.position < ${l.position} or (o.position = ${l.position} and o.id < ${l.id})))`,
    })
    .where(and(eq(l.boardId, boardId), isNull(l.archivedAt), ne(l.id, exceptId)));
}

routes.get("/v1/projects/:id/boards", async (c) => {
  const { db, viewer, origin } = ctx(c);
  const access = await projectAccess(db, viewer, c.req.param("id"));
  const project = (await db.select().from(schema.projects).where(eq(schema.projects.id, access.projectId)).get())!;
  const [view] = await projectViews(db, origin, viewer, [project]);
  return c.json({ items: view?.boards ?? [] });
});

routes.get("/v1/boards/:id", async (c) => {
  const { db, viewer, origin } = ctx(c);
  const board = await boardOr404(db, c.req.param("id"));
  const access = await projectAccess(db, viewer, board.projectId);
  const project = (await db.select().from(schema.projects).where(eq(schema.projects.id, board.projectId)).get())!;
  const { perLane } = parseQuery(c, boardQuery);
  return c.json(await boardView(db, origin, viewer, board, project, access, perLane));
});

/** The board's archived cards, newest archived first: the Archived view, where they can be restored. */
routes.get("/v1/boards/:id/archived-cards", async (c) => {
  const { db, viewer, origin } = ctx(c);
  const board = await boardOr404(db, c.req.param("id"));
  await projectAccess(db, viewer, board.projectId);
  const items = await cardSummaries(db, origin, viewer, and(eq(schema.cards.boardId, board.id), isNotNull(schema.cards.archivedAt))!);
  items.sort((a, b) => (b.archivedAt ?? "").localeCompare(a.archivedAt ?? ""));
  return c.json<{ items: CardSummary[] }>({ items });
});

routes.get("/v1/lists/:id/cards", async (c) => {
  const { db, viewer, origin } = ctx(c);
  const list = await listOr404(db, c.req.param("id"));
  const board = await boardOr404(db, list.boardId);
  await projectAccess(db, viewer, board.projectId);
  const { offset, limit } = parseQuery(c, laneCardsQuery);
  return c.json<LaneCardsPage>(await laneCardsPage(db, origin, viewer, list.id, offset, limit));
});

routes.post("/v1/boards/:id/lists", async (c) => {
  const { db, viewer } = ctx(c);
  const board = await boardOr404(db, c.req.param("id"));
  const access = await projectAccess(db, viewer, board.projectId);
  assertEditable(access);
  const { name } = await parseBody(c, listCreateBody);
  const lanes = await boardLanes(db, board.id);
  if (lanes.some((l) => l.name.toLowerCase() === name.toLowerCase())) conflict(`This board already has a lane called ${name}.`);
  // New lanes go before Done, where work usually happens.
  const doneIndex = lanes.findIndex((l) => l.isDone);
  const at = place(lanes.map((l) => l.position), doneIndex >= 0 ? doneIndex : lanes.length);
  const now = Date.now();
  const id = newId("lst", now);
  const items: BatchItem<"sqlite">[] = [];
  if (at.renumber) items.push(renumberLanes(db, board.id, id));
  items.push(db.insert(schema.lists).values({ id, boardId: board.id, name, position: at.position, wipLimit: null, isDone: false, createdAt: now }));
  items.push(...activityItems(db, { projectId: board.projectId, actorId: viewer.id, now, events: [{ kind: "lane_added", summary: `added the lane ${name}` }] }));
  await runBatch(db, items);
  return c.json(laneView((await listOr404(db, id))), 201);
});

routes.patch("/v1/lists/:id", async (c) => {
  const { db, viewer } = ctx(c);
  const list = await listOr404(db, c.req.param("id"));
  const board = await boardOr404(db, list.boardId);
  const access = await projectAccess(db, viewer, board.projectId);
  assertEditable(access);
  const body = await parseBody(c, listUpdateBody);
  const set: Partial<typeof schema.lists.$inferInsert> = {};
  const events: ActivityDraft[] = [];
  if (body.name !== undefined && body.name !== list.name) {
    const clash = await db
      .select({ id: schema.lists.id })
      .from(schema.lists)
      .where(and(eq(schema.lists.boardId, list.boardId), isNull(schema.lists.archivedAt), ne(schema.lists.id, list.id), sql`lower(${schema.lists.name}) = ${body.name.toLowerCase()}`))
      .get();
    if (clash) conflict(`This board already has a lane called ${body.name}.`);
    set.name = body.name;
    events.push({ kind: "lane_updated", summary: `renamed the lane ${list.name} to ${body.name}` });
  }
  if (body.wipLimit !== undefined && body.wipLimit !== list.wipLimit) {
    set.wipLimit = body.wipLimit;
    events.push({ kind: "lane_updated", summary: body.wipLimit === null ? `removed the card limit on ${list.name}` : `set a limit of ${body.wipLimit} cards on ${list.name}` });
  }
  if (events.length > 0) {
    const now = Date.now();
    await runBatch(db, [db.update(schema.lists).set(set).where(eq(schema.lists.id, list.id)), ...activityItems(db, { projectId: board.projectId, actorId: viewer.id, now, events })]);
  }
  return c.json(laneView(await listOr404(db, list.id)));
});

routes.post("/v1/lists/:id/move", async (c) => {
  const { db, viewer } = ctx(c);
  const list = await listOr404(db, c.req.param("id"));
  const board = await boardOr404(db, list.boardId);
  const access = await projectAccess(db, viewer, board.projectId);
  assertEditable(access);
  const { index } = await parseBody(c, listMoveBody);
  const lanes = await boardLanes(db, board.id);
  const others = lanes.filter((l) => l.id !== list.id).sort((a, b) => a.position - b.position || (a.id < b.id ? -1 : 1));
  const at = place(others.map((l) => l.position), index);
  const now = Date.now();
  const newOrder = placeId(others.map((l) => l.id), list.id, index);
  const items: BatchItem<"sqlite">[] = [];
  if (at.renumber) items.push(renumberLanes(db, board.id, list.id));
  items.push(db.update(schema.lists).set({ position: at.position }).where(eq(schema.lists.id, list.id)));
  items.push(...activityItems(db, { projectId: board.projectId, actorId: viewer.id, now, events: [{ kind: "lane_updated", summary: `moved the lane ${list.name} to position ${newOrder.indexOf(list.id) + 1}` }] }));
  await runBatch(db, items);
  return c.json({ items: (await boardLanes(db, board.id)).map(laneView) });
});
