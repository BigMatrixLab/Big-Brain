// Cloudflare Pages Function: forwards /ws/* (chat and voice WebSockets) to the Big Brain API on the backend account (decision 0019,
// docs/12-deployment/frontend-pages-setup.md). The API refuses requests without PROXY_SECRET, so the browser
// only ever talks to ops.big-matrix.com. functions/api/[[path]].ts is the same file for the JSON API.
interface Env {
  API_ORIGIN?: string;
  PROXY_SECRET?: string;
}

// Public address of the backend Worker. The API_ORIGIN variable overrides it.
const DEFAULT_API_ORIGIN = "https://big-brain-api.bigmatrixsolutions.workers.dev";

export async function onRequest({ request, env }: { request: Request; env: Env }): Promise<Response> {
  if (!env.PROXY_SECRET) {
    return Response.json({ error: { code: "unavailable", message: "The API is not connected yet: PROXY_SECRET is not set on this Pages project.", details: {} } }, { status: 503 });
  }
  const url = new URL(request.url);
  const target = new URL(url.pathname + url.search, env.API_ORIGIN || DEFAULT_API_ORIGIN);
  const forwarded = new Request(target.toString(), request);
  forwarded.headers.set("x-bb-proxy", env.PROXY_SECRET);
  const ip = request.headers.get("cf-connecting-ip");
  if (ip) forwarded.headers.set("x-bb-client-ip", ip);
  else forwarded.headers.delete("x-bb-client-ip");
  return fetch(forwarded, { redirect: "manual" });
}
