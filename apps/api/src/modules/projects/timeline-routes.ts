import type { TimelinePage } from "@big-brain/types";
import { timelineQuery } from "@big-brain/validation";
import { Hono } from "hono";
import { isSuperadmin } from "../../common/permissions";
import { decodeCursor, mergeTimeline, type TimelineRow } from "../../common/timeline";
import { parseQuery } from "../../common/validate";
import type { AppEnv } from "../../env";
import { financeHistoryForProject } from "../finance/service";
import { fundCallHistoryForProject } from "../fund-tracker/service";
import { ctx } from "./context";
import { historyForProject } from "./timeline";
import { projectAccess } from "./service";

// GET /v1/projects/:id/timeline (docs/01-product/connected-plan.md, Phase 4): card history for members, Admins and
// Superadmins; the project's expense requests, funds and funding call only for Superadmins (the Money tab rule).
export const routes = new Hono<AppEnv>();

routes.get("/v1/projects/:id/timeline", async (c) => {
  const { db, viewer, origin } = ctx(c);
  const access = await projectAccess(db, viewer, c.req.param("id"));
  const query = parseQuery(c, timelineQuery);
  const opts = { before: decodeCursor(query.before), limit: query.limit };
  const sources: Promise<TimelineRow[]>[] = [historyForProject(db, access.projectId, opts)];
  if (isSuperadmin(viewer)) sources.push(financeHistoryForProject(db, access.projectId, opts), fundCallHistoryForProject(db, access.projectId, opts));
  return c.json<TimelinePage>(await mergeTimeline(db, origin, await Promise.all(sources), query.limit));
});
