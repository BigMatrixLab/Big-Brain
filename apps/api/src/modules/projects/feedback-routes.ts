import { schema } from "@big-brain/db";
import { FEEDBACK_KIND_WORD, FEEDBACK_PROJECT_NAME, feedbackBody } from "@big-brain/validation";
import { and, asc, eq, gte, isNull, sql } from "drizzle-orm";
import type { BatchItem } from "drizzle-orm/batch";
import { Hono } from "hono";
import { conflict, rateLimited } from "../../common/errors";
import { parseBody } from "../../common/validate";
import type { AppEnv } from "../../env";
import { newCardItems, touchProject } from "./card-create";
import { ctx } from "./context";
import { runBatch } from "./util";

export const routes = new Hono<AppEnv>();

/** Feedback cards one person may send per hour. */
export const FEEDBACK_PER_HOUR = 5;
const HOUR_MS = 3_600_000;
const TODO_LANE = /^to[\s-]?do$/i;

/**
 * "Send feedback": any signed-in person adds a card to the To do lane of the development project
 * (FEEDBACK_PROJECT_NAME). The sender does not need to be a member. 4 queries and one batch.
 */
routes.post("/v1/feedback", async (c) => {
  const { db, viewer } = ctx(c);
  const body = await parseBody(c, feedbackBody);
  const { projects, boards, lists, cards, labels, cardLabels } = schema;

  const project = await db
    .select({ id: projects.id })
    .from(projects)
    .where(and(sql`lower(${projects.name}) = ${FEEDBACK_PROJECT_NAME.toLowerCase()}`, isNull(projects.archivedAt)))
    .get();
  if (!project) conflict(`Feedback is not set up yet. Ask a Superadmin to create the project ${FEEDBACK_PROJECT_NAME}.`);

  const now = Date.now();
  const recent = await db
    .select({ n: sql<number>`count(*)` })
    .from(cards)
    .where(and(eq(cards.projectId, project.id), eq(cards.createdBy, viewer.id), gte(cards.createdAt, now - HOUR_MS)))
    .get();
  if ((recent?.n ?? 0) >= FEEDBACK_PER_HOUR) rateLimited(`You have sent ${FEEDBACK_PER_HOUR} pieces of feedback in the last hour. Try again later.`);

  const lanes = await db
    .select({ boardId: boards.id, listId: lists.id, listName: lists.name })
    .from(lists)
    .innerJoin(boards, eq(boards.id, lists.boardId))
    .where(and(eq(boards.projectId, project.id), isNull(boards.archivedAt), isNull(lists.archivedAt)))
    .orderBy(asc(boards.position), asc(lists.position))
    .all();
  const target = lanes.find((l) => TODO_LANE.test(l.listName)) ?? lanes[0];
  if (!target) conflict(`The project ${FEEDBACK_PROJECT_NAME} has no lane to add feedback to.`);

  const kind = FEEDBACK_KIND_WORD[body.kind];
  const description = [`**Type:** ${kind}`, `**From:** ${viewer.name}`, ...(body.page ? [`**Page:** ${body.page}`] : []), "", body.details].join("\n").trim();
  const made = newCardItems(db, { projectId: project.id, target, actorId: viewer.id, now, title: body.title, description });
  const items: BatchItem<"sqlite">[] = [...made.items, touchProject(db, project.id, now)];

  // A label named like the kind ("Bug", "Idea"), when the board has one.
  const label = await db
    .select({ id: labels.id })
    .from(labels)
    .where(and(eq(labels.boardId, target.boardId), sql`lower(${labels.name}) = ${kind.toLowerCase()}`))
    .get();
  if (label) items.push(db.insert(cardLabels).values({ cardId: made.id, labelId: label.id }));

  await runBatch(db, items);
  const row = await db.select({ ref: cards.reference }).from(cards).where(eq(cards.id, made.id)).get();
  return c.json({ ref: row?.ref ?? "" }, 201);
});
