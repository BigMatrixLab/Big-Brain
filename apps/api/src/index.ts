import { Hono } from "hono";
import type { AppEnv } from "./env";
import { handleError } from "./common/errors";
import { dbMiddleware, originGuard } from "./common/http";
import { sessionMiddleware } from "./common/session";
import { apiModules } from "./modules";
import { wsRoutes } from "./modules/chat/ws";
import { voiceWsRoutes } from "./modules/voice/ws";

const app = new Hono<AppEnv>();

app.onError(handleError);

for (const prefix of ["/api/*", "/ws/*"]) {
  app.use(prefix, originGuard, dbMiddleware, sessionMiddleware);
}

for (const module of apiModules) app.route("/api", module);
app.route("/", wsRoutes);
app.route("/", voiceWsRoutes);

app.all("/api/*", (c) => c.json({ error: { code: "not_found", message: "There is no such API route.", details: {} } }, 404));

// Everything else is the web app's static build (normally served before the Worker runs).
app.all("*", (c) => c.env.ASSETS.fetch(c.req.raw));

export default { fetch: app.fetch } satisfies ExportedHandler<AppEnv["Bindings"]>;

export { Conversation } from "./durable/conversation";
export { Dispatcher } from "./durable/dispatcher";
export { VoiceDirectory } from "./durable/voice-directory";
export { VoiceLine } from "./durable/voice-line";
export { VoiceRoom } from "./durable/voice-room";
