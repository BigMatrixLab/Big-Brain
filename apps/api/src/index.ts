import { Hono } from "hono";
import type { AppEnv } from "./env";
import { handleError } from "./common/errors";
import { dbMiddleware, originGuard } from "./common/http";
import { sessionMiddleware } from "./common/session";
import { apiModules } from "./modules";
import { wsRoutes } from "./modules/chat/ws";

const app = new Hono<AppEnv>();

app.onError(handleError);

for (const prefix of ["/api/*", "/ws/*"]) {
  app.use(prefix, originGuard, dbMiddleware, sessionMiddleware);
}

for (const module of apiModules) app.route("/api", module);
app.route("/", wsRoutes);

app.all("/api/*", (c) => c.json({ error: { code: "not_found", message: "There is no such API route.", details: {} } }, 404));

// Everything else is the web app's static build (normally served before the Worker runs).
app.all("*", (c) => c.env.ASSETS.fetch(c.req.raw));

export default { fetch: app.fetch } satisfies ExportedHandler<AppEnv["Bindings"]>;

export { Conversation } from "./durable/conversation";
export { Dispatcher } from "./durable/dispatcher";
// Kept so the live voice room data survives a deploy of this branch (see the file).
export { VoiceDirectory, VoiceLine, VoiceRoom } from "./durable/voice-placeholders";
