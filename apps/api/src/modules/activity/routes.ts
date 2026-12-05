import { updateActivityEmailBody } from "@big-brain/validation";
import { Hono } from "hono";
import { requireLevel } from "../../common/session";
import { parseBody } from "../../common/validate";
import type { AppEnv } from "../../env";
import "./jobs";
import { getSettings, updateSettings } from "./service";

// Superadmin activity email settings (docs/07-api/README.md, "Activity email").
export const routes = new Hono<AppEnv>();

const SUPER_ONLY = "Only Superadmins get activity emails.";

routes.get("/v1/me/activity-email", async (c) => {
  const viewer = requireLevel(c, "superadmin", SUPER_ONLY);
  return c.json(await getSettings(c.var.db, viewer.id));
});

routes.put("/v1/me/activity-email", async (c) => {
  const viewer = requireLevel(c, "superadmin", SUPER_ONLY);
  const body = await parseBody(c, updateActivityEmailBody);
  return c.json(await updateSettings(c.var.db, viewer.id, body));
});
