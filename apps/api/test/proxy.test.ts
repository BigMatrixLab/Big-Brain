import { Hono } from "hono";
import { describe, expect, it } from "vitest";
import type { AppEnv, Env } from "../src/env";
import { asSeenByVisitor, clientIp, proxyGuard } from "../src/common/proxy";

// Decision 0019: with PROXY_SECRET set, only the web app's proxy Worker (and the cron Worker on /api/internal/) gets in.

function app() {
  const a = new Hono<AppEnv>();
  a.use("*", proxyGuard);
  a.all("*", (c) => c.json({ ip: clientIp(c) }));
  return a;
}

const SECRET = "proxy-secret-for-tests";
const withSecret = { PROXY_SECRET: SECRET } as unknown as Env;
const without = {} as unknown as Env;

async function ipOf(res: Response): Promise<string | null> {
  return ((await res.json()) as { ip: string | null }).ip;
}

describe("proxy guard", () => {
  it("lets everything through when no proxy secret is set, using Cloudflare's IP", async () => {
    const res = await app().request("/api/v1/me", { headers: { "cf-connecting-ip": "1.1.1.1", "x-bb-client-ip": "9.9.9.9" } }, without);
    expect(res.status).toBe(200);
    expect(await ipOf(res)).toBe("1.1.1.1");
  });

  it("refuses a request without the proxy header", async () => {
    const res = await app().request("/api/v1/me", {}, withSecret);
    expect(res.status).toBe(403);
    expect(await res.json()).toMatchObject({ error: { code: "forbidden" } });
  });

  it("refuses a wrong proxy secret, including one of a different length", async () => {
    for (const given of ["proxy-secret-for-testz", "short"]) {
      const res = await app().request("/ws/chat", { headers: { "x-bb-proxy": given } }, withSecret);
      expect(res.status).toBe(403);
    }
  });

  it("accepts the proxy secret and trusts the forwarded visitor IP", async () => {
    const res = await app().request("/api/v1/me", { headers: { "x-bb-proxy": SECRET, "x-bb-client-ip": "9.9.9.9", "cf-connecting-ip": "2.2.2.2" } }, withSecret);
    expect(res.status).toBe(200);
    expect(await ipOf(res)).toBe("9.9.9.9");
  });

  it("lets the cron Worker reach internal jobs without the proxy, ignoring a forged client IP", async () => {
    const res = await app().request("/api/internal/jobs/logbook-reminder", { headers: { "x-bb-client-ip": "9.9.9.9", "cf-connecting-ip": "3.3.3.3" } }, withSecret);
    expect(res.status).toBe(200);
    expect(await ipOf(res)).toBe("3.3.3.3");
  });
});

describe("requests from the proxy are readdressed to the app's own address", () => {
  const api = "https://big-brain-api.example.workers.dev/api/v1/files/f1/url?download=1";
  const env = { PROXY_SECRET: SECRET, APP_URL: "https://ops.example.com" } as unknown as Env;

  it("moves a proxied request to APP_URL's origin, keeping path, query and headers", async () => {
    const out = await asSeenByVisitor(new Request(api, { headers: { "x-bb-proxy": SECRET, accept: "application/json" } }), env);
    expect(out.url).toBe("https://ops.example.com/api/v1/files/f1/url?download=1");
    expect(out.headers.get("accept")).toBe("application/json");
  });

  it("leaves requests without the right secret, or without a proxy secret configured, alone", async () => {
    for (const [headers, e] of [[{}, env], [{ "x-bb-proxy": "wrong" }, env], [{ "x-bb-proxy": SECRET }, without]] as const) {
      const out = await asSeenByVisitor(new Request(api, { headers }), e);
      expect(out.url).toBe(api);
    }
  });
});
