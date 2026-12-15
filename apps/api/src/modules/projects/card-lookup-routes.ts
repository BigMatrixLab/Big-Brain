import { laneFinished } from "./finished";
import { schema } from "@big-brain/db";
import { CARD_LOOKUP_MAX, type ChatCardLink } from "@big-brain/types";
import { and, eq, inArray, isNull } from "drizzle-orm";
import { Hono } from "hono";
import type { AppEnv } from "../../env";
import { isAdmin } from "../../common/permissions";
import { ctx } from "./context";

/*
 * Card links in chat: GET /v1/cards/lookup?refs=SCR-42,LED-3 gives the title and place of each card the viewer may
 * open (a member of its project, or an Admin). Cards they may not open are left out, so this never confirms that one exists.
 * Three queries at most.
 */
export const routes = new Hono<AppEnv>();

const REFERENCE = /^[A-Za-z0-9]{2,10}-\d{1,6}$/;

routes.get("/v1/cards/lookup", async (c) => {
  const { db, viewer } = ctx(c);
  const refs = [...new Set((c.req.query("refs") ?? "").split(",").map((r) => r.trim().toUpperCase()).filter((r) => REFERENCE.test(r)))].slice(0, CARD_LOOKUP_MAX);
  if (refs.length === 0) return c.json([] satisfies ChatCardLink[]);
  const rows = await db
    .select({ reference: schema.cards.reference, title: schema.cards.title, projectId: schema.cards.projectId, projectName: schema.projects.name, listName: schema.lists.name, done: laneFinished })
    .from(schema.cards)
    .innerJoin(schema.projects, eq(schema.projects.id, schema.cards.projectId))
    .innerJoin(schema.lists, eq(schema.lists.id, schema.cards.listId))
    .where(and(inArray(schema.cards.reference, refs), isNull(schema.cards.archivedAt)))
    .all();
  let allowed: Set<string> | null = null;
  if (!isAdmin(viewer) && rows.length > 0) {
    const mine = await db
      .select({ projectId: schema.projectMembers.projectId })
      .from(schema.projectMembers)
      .where(and(eq(schema.projectMembers.userId, viewer.id), isNull(schema.projectMembers.removedAt), inArray(schema.projectMembers.projectId, [...new Set(rows.map((r) => r.projectId))])))
      .all();
    allowed = new Set(mine.map((m) => m.projectId));
  }
  return c.json(rows.filter((r) => !allowed || allowed.has(r.projectId)) satisfies ChatCardLink[]);
});
