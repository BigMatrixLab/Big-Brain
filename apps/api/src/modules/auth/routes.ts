import { Hono } from "hono";
import type { AppEnv } from "../../env";
import { routes as invites } from "./invites";
import { routes as passkeys } from "./passkeys";
import { routes as password } from "./password";
import { routes as signin } from "./signin";
import { routes as twofactor } from "./twofactor";

// Routes for the auth module (docs/07-api/README.md). Paths start with /v1 or /auth; mounted under /api.
export const routes = new Hono<AppEnv>();

routes.route("/", signin);
routes.route("/", password);
routes.route("/", passkeys);
routes.route("/", twofactor);
routes.route("/", invites);
