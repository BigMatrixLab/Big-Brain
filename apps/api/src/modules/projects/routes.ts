import { Hono } from "hono";
import type { AppEnv } from "../../env";
import { routes as boards } from "./board-routes";
import { routes as cardChat } from "./card-chat-routes";
import { routes as cardLookup } from "./card-lookup-routes";
import { routes as cardDetails } from "./card-detail-routes";
import { routes as cards } from "./card-routes";
import { routes as feedback } from "./feedback-routes";
import { routes as files } from "./file-routes";
import "./files";
import { routes as folders } from "./folder-routes";
import { routes as hub } from "./hub-routes";
import { routes as notes } from "./notes-routes";
import { routes as projects } from "./project-routes";
import { routes as relief } from "./relief-routes";
import { routes as timeline } from "./timeline-routes";

// Routes for the projects module (docs/07-api/README.md). Paths start with /v1 or /auth; mounted under /api.
export const routes = new Hono<AppEnv>();

routes.route("/", projects);
routes.route("/", boards);
// Before cards: "/v1/cards/lookup" must not be read as a card id.
routes.route("/", cardLookup);
routes.route("/", cards);
routes.route("/", cardDetails);
routes.route("/", relief);
routes.route("/", cardChat);
routes.route("/", feedback);
routes.route("/", files);
routes.route("/", folders);
routes.route("/", notes);
routes.route("/", hub);
routes.route("/", timeline);
