import { SEARCH_MAX_PER_KIND } from "@big-brain/shared";
import type { SearchResult } from "@big-brain/types";
import { searchQuery } from "@big-brain/validation";
import { Hono } from "hono";
import type { AppEnv } from "../../env";
import { isSuperadmin } from "../../common/permissions";
import { requireViewer } from "../../common/session";
import { parseQuery } from "../../common/validate";
import { searchChannels } from "../chat/service";
import { searchDocuments } from "../documents/service";
import { searchFunds } from "../finance/service";
import { canUseTracker, searchFundCalls } from "../fund-tracker/service";
import { searchMeetings } from "../meetings/service";
import { searchPeople } from "../people/service";
import { searchCards, searchProjects } from "../projects/service";

// GET /v1/search?q= (docs/07-api/README.md, "Search"): fans out to each module's search function. Each applies the
// module's own visibility rule, so a hit is something the viewer could open. At most 8 per kind and about 13
// D1 queries in all (people 1 to 3, projects 1, cards 1, meetings 2, channels 1, documents 1, funds 1, funding calls 1);
// no Durable Object call, so chat message bodies are not searched here.
export const routes = new Hono<AppEnv>();

routes.get("/v1/search", async (c) => {
  const viewer = requireViewer(c);
  const { q } = parseQuery(c, searchQuery);
  const db = c.var.db;
  const n = SEARCH_MAX_PER_KIND;
  const money = isSuperadmin(viewer);
  // One kind after another, in the order the results are listed.
  const results: SearchResult[] = [
    ...(await searchPeople(db, viewer, q, n)),
    ...(await searchProjects(db, viewer, q, n)),
    ...(await searchCards(db, viewer, q, n)),
    ...(await searchMeetings(db, viewer, q, n)),
    ...(await searchChannels(db, viewer, q, n)),
    ...(await searchDocuments(db, viewer, q, n)),
    ...(money ? await searchFunds(db, q, n) : []),
    ...(canUseTracker(viewer) ? await searchFundCalls(db, q, n) : []),
  ];
  return c.json(results);
});
