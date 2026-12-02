import { projectAvailabilityQuery, projectLogbookMentionsQuery } from "@big-brain/validation";
import { Hono } from "hono";
import { requireLevel } from "../../common/session";
import { parseQuery } from "../../common/validate";
import type { AppEnv } from "../../env";
import { clock } from "../finance/rules";
import { ctx } from "./context";
import { projectAvailability, projectLogbookMentions, projectMoney } from "./hub";
import { projectAccess } from "./service";

// The project hub (docs/01-product/connected-plan.md, Phase 2): Money, team availability and Log Book mentions.
export const routes = new Hono<AppEnv>();

const MONEY_ONLY = "A project's money is limited to Superadmins.";

routes.get("/v1/projects/:id/money", async (c) => {
  const viewer = requireLevel(c, "superadmin", MONEY_ONLY);
  const { db } = ctx(c);
  const access = await projectAccess(db, viewer, c.req.param("id"));
  return c.json(await projectMoney(c, db, viewer, { id: access.projectId, name: access.name }));
});

routes.get("/v1/projects/:id/availability", async (c) => {
  const { db, viewer, origin } = ctx(c);
  const access = await projectAccess(db, viewer, c.req.param("id"));
  const { from, to } = parseQuery(c, projectAvailabilityQuery);
  return c.json(await projectAvailability(db, viewer, origin, access.projectId, from, to));
});

routes.get("/v1/projects/:id/logbook-mentions", async (c) => {
  const { db, viewer, origin } = ctx(c);
  const access = await projectAccess(db, viewer, c.req.param("id"));
  const { weeks } = parseQuery(c, projectLogbookMentionsQuery);
  return c.json(await projectLogbookMentions(db, origin, access.projectId, weeks, clock.now()));
});
