import { Hono } from "hono";
import type { AppEnv } from "../../env";
import { routes as accounts } from "./accounts";
import { routes as invites } from "./invites";
import { routes as me } from "./me";
import { routes as offboard } from "./offboard-routes";
import { routes as prefs } from "./prefs";
import { routes as profile } from "./profile-routes";
import { routes as sessions } from "./sessions";
import { routes as signature } from "./signature";
import { routes as timeline } from "./timeline-routes";
import "./jobs";

// Routes for the people module (docs/07-api/README.md). Paths start with /v1 or /auth; mounted under /api.
export const routes = new Hono<AppEnv>();

routes.route("/", me);
routes.route("/", prefs);
routes.route("/", signature);
routes.route("/", sessions);
routes.route("/", invites);
// Before accounts: /v1/people/openable must not be read as /v1/people/:id.
routes.route("/", profile);
routes.route("/", timeline);
routes.route("/", offboard);
routes.route("/", accounts);
