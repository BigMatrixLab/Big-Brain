// Cloudflare Pages Function: forwards /ws/* (chat and voice WebSockets) to the Big Brain API on the backend account (decision 0019,
// docs/12-deployment/frontend-pages-setup.md). The API refuses requests without PROXY_SECRET, so the browser
// only ever talks to ops.big-matrix.com. functions/api/[[path]].ts is the same file for the JSON API.
interface Env {
  API_ORIGIN?: string;
  PROXY_SECRET?: string;
}

// Built-in defaults, so Pages needs no variables. API_ORIGIN and PROXY_SECRET variables override them.
// The secret is committed on purpose (owner's decision, 8 Dec 2026). To rotate it, run
// `tsx scripts/backend-setup.ts` with a new PROXY_SECRET, upload it, and change it here.
const DEFAULT_API_ORIGIN = "https://big-brain-api.bigmatrixsolutions.workers.dev";
const DEFAULT_PROXY_SECRET = "vnfMRSM4IkdPDbLbAR3ij3l6smVfFI9UWmmwzRRZC0I";

export async function onRequest({ request, env }: { request: Request; env: Env }): Promise<Response> {
  const url = new URL(request.url);
  const target = new URL(url.pathname + url.search, env.API_ORIGIN || DEFAULT_API_ORIGIN);
  const forwarded = new Request(target.toString(), request);
  forwarded.headers.set("x-bb-proxy", env.PROXY_SECRET || DEFAULT_PROXY_SECRET);
  const ip = request.headers.get("cf-connecting-ip");
  if (ip) forwarded.headers.set("x-bb-client-ip", ip);
  else forwarded.headers.delete("x-bb-client-ip");
  return fetch(forwarded, { redirect: "manual" });
}
