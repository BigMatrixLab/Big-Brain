import { Hono } from "hono";
import type { AppEnv } from "../../env";
import { categoryRoutes } from "./categories";
import { conversationRoutes } from "./conversation-routes";
import "./files";
import { gifRoutes } from "./gifs";
import { linkPreviewRoutes } from "./link-preview";
import { messageRoutes } from "./message-routes";
import { reminderRoutes } from "./reminder-routes";
import { scheduledRoutes } from "./scheduled-routes";
import { groupRoutes } from "./group-routes";
import { savedRoutes } from "./saved-routes";

// Routes for the chat module (docs/07-api/README.md). Paths start with /v1 or /auth; mounted under /api.
export const routes = new Hono<AppEnv>();

routes.route("/", conversationRoutes);
routes.route("/", categoryRoutes);
routes.route("/", messageRoutes);
routes.route("/", gifRoutes);
routes.route("/", linkPreviewRoutes);
routes.route("/", savedRoutes);
routes.route("/", reminderRoutes);
routes.route("/", scheduledRoutes);
routes.route("/", groupRoutes);
