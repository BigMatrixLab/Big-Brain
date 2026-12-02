import type { TimelinePage } from "@big-brain/types";
import { timelineQuery } from "@big-brain/validation";
import { Hono } from "hono";
import { apiOrigin } from "../../common/people";
import { isAdmin, isSuperadmin } from "../../common/permissions";
import { requireViewer } from "../../common/session";
import { decodeCursor, mergeTimeline, type TimelineRow } from "../../common/timeline";
import { parseQuery } from "../../common/validate";
import type { AppEnv } from "../../env";
import { auditHistoryForPerson } from "../audit/service";
import { documentHistoryForPerson } from "../documents/service";
import { financeHistoryForPerson } from "../finance/service";
import { fundCallHistoryForPerson } from "../fund-tracker/service";
import { leaveHistoryForPerson } from "../leave/service";
import { cardHistoryForPerson, projectsOfPerson } from "../projects/service";
import { requireProfileAccess } from "./access";

// GET /v1/people/:id/timeline (docs/01-product/connected-plan.md, Phase 4): one merged, paged list. Each source
// keeps the audience of the matching tab: cards for anyone who may open the profile (a project Lead only in
// projects they share), money, leave and documents for Superadmins and the person, funding calls and audit for Superadmins.
export const routes = new Hono<AppEnv>();

routes.get("/v1/people/:id/timeline", async (c) => {
  const viewer = requireViewer(c);
  const db = c.var.db;
  const origin = apiOrigin(c);
  const row = await requireProfileAccess(db, origin, viewer, c.req.param("id"));
  const query = parseQuery(c, timelineQuery);
  const opts = { before: decodeCursor(query.before), limit: query.limit };
  const personId = row.user.id;
  const self = viewer.id === personId;
  const superadmin = isSuperadmin(viewer);
  const sharedOnly = !self && viewer.level === "member";
  const projectIds = sharedOnly ? (await projectsOfPerson(db, personId, { sharedWith: viewer.id })).map((p) => p.projectId) : null;
  const sources: Promise<TimelineRow[]>[] = [cardHistoryForPerson(db, personId, projectIds, opts)];
  if (superadmin || self) {
    sources.push(financeHistoryForPerson(db, personId, opts), leaveHistoryForPerson(db, personId, opts), documentHistoryForPerson(db, personId, isAdmin(viewer), opts));
  }
  if (superadmin) sources.push(fundCallHistoryForPerson(db, personId, opts), auditHistoryForPerson(db, personId, opts));
  return c.json<TimelinePage>(await mergeTimeline(db, origin, await Promise.all(sources), query.limit));
});
