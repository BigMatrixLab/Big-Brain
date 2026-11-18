import type { Db } from "@big-brain/db";
import type { Context } from "hono";
import type { AppEnv } from "../../env";
import { apiOrigin } from "../../common/people";
import { requireViewer, type Viewer } from "../../common/session";

export interface Ctx {
  db: Db;
  viewer: Viewer;
  origin: string;
}

/** The signed-in person, the database and this API's origin, for every route here. */
export function ctx(c: Context<AppEnv>): Ctx {
  return { db: c.var.db, viewer: requireViewer(c), origin: apiOrigin(c) };
}
