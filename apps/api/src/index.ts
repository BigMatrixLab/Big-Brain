import { Hono } from "hono";
import type { AppEnv } from "./env";
import { handleError } from "./common/errors";
import { dbMiddleware, originGuard } from "./common/http";
import { asSeenByVisitor, proxyGuard } from "./common/proxy";
import { sessionMiddleware } from "./common/session";
import { apiModules } from "./modules";
import { wsRoutes } from "./modules/chat/ws";
import { voiceWsRoutes } from "./modules/voice/ws";

const app = new Hono<AppEnv>();

app.onError(handleError);

for (const prefix of ["/api/*", "/ws/*"]) {
  app.use(prefix, proxyGuard, originGuard, dbMiddleware, sessionMiddleware);
}

for (const module of apiModules) app.route("/api", module);
app.route("/", wsRoutes);
app.route("/", voiceWsRoutes);

app.all("/api/*", (c) => c.json({ error: { code: "not_found", message: "There is no such API route.", details: {} } }, 404));

// Everything else is the web app's static build (normally served before the Worker runs). An API-only
// Worker (decision 0019, the web app on another account) has no ASSETS binding.
app.all("*", (c) => (c.env.ASSETS ? c.env.ASSETS.fetch(c.req.raw) : c.json({ error: { code: "not_found", message: "This address serves the API only.", details: {} } }, 404)));

export default {
  fetch: async (request, env, ctx) => app.fetch(await asSeenByVisitor(request, env), env, ctx),
} satisfies ExportedHandler<AppEnv["Bindings"]>;

export { Conversation } from "./durable/conversation";
export { Dispatcher } from "./durable/dispatcher";
export { VoiceDirectory } from "./durable/voice-directory";
export { VoiceLine } from "./durable/voice-line";
export { VoiceRoom } from "./durable/voice-room";
