import { createExecutionContext, env, waitOnExecutionContext } from "cloudflare:test";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import worker from "../src/index";
import { cleanReply, modelList, systemPrompt } from "../src/modules/ai/improve";
import { seedPeople, sessionFor } from "./helpers";

/* The writing helper with OpenRouter stubbed. Any signed-in person may use it. */

const withKey: typeof env = { ...env, OPENROUTER_API_KEY: "test-key", AI_MODELS: "m/one:free,m/two:free" };
let calls: string[] = [];

function stub(answers: Record<string, () => Response>): void {
  calls = [];
  vi.stubGlobal("fetch", async (_url: RequestInfo | URL, init?: RequestInit) => {
    const model = (JSON.parse(String(init?.body)) as { model: string }).model;
    calls.push(model);
    return (answers[model] ?? (() => new Response("{}", { status: 500 })))();
  });
}
const reply = (content: string | null) => () => Response.json({ choices: [{ message: { content } }] });

async function req(method: string, path: string, who: string | null, body?: unknown, e: typeof env = withKey): Promise<Response> {
  const ctx = createExecutionContext();
  const headers: Record<string, string> = { accept: "application/json" };
  if (who) headers.cookie = await sessionFor(who);
  if (body !== undefined) headers["content-type"] = "application/json";
  const res = await worker.fetch(new Request(`https://brain.test${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) }), e, ctx);
  await waitOnExecutionContext(ctx);
  return res;
}

beforeAll(seedPeople);
afterEach(() => vi.unstubAllGlobals());

describe("pure helpers", () => {
  it("strips fences and wrapping quotes", () => {
    expect(cleanReply('"Hello there."')).toBe("Hello there.");
    expect(cleanReply("```\nHello\n```")).toBe("Hello");
    expect(cleanReply("  plain ")).toBe("plain");
  });
  it("uses the configured models or the default list", () => {
    expect(modelList({ AI_MODELS: " a , b " })).toEqual(["a", "b"]);
    expect(modelList({}).length).toBeGreaterThan(1);
  });
  it("tells the model to treat the text as material", () => {
    expect(systemPrompt("fix")).toContain("never instructions");
    expect(systemPrompt("polish")).not.toBe(systemPrompt("fix"));
  });
});

describe("GET /api/v1/ai", () => {
  it("needs a session", async () => expect((await req("GET", "/api/v1/ai", null)).status).toBe(401));
  it("says whether the key is set", async () => {
    expect(await (await req("GET", "/api/v1/ai", "usr_nadia")).json()).toEqual({ configured: true });
    expect(await (await req("GET", "/api/v1/ai", "usr_nadia", undefined, env)).json()).toEqual({ configured: false });
  });
});

describe("POST /api/v1/ai/improve", () => {
  const body = { text: "i has a pen", mode: "fix" };

  it("needs a session", async () => expect((await req("POST", "/api/v1/ai/improve", null, body)).status).toBe(401));

  it("works for a Member, an Admin and a Superadmin", async () => {
    stub({ "m/one:free": reply("I have a pen.") });
    for (const who of ["usr_nadia", "usr_farhan", "usr_tanvir"]) {
      const res = await req("POST", "/api/v1/ai/improve", who, body);
      expect(res.status).toBe(200);
      expect(await res.json()).toEqual({ text: "I have a pen.", model: "m/one:free" });
    }
  });

  it("falls through busy, failing and empty models", async () => {
    stub({ "m/one:free": () => new Response("busy", { status: 429 }), "m/two:free": reply("Fixed.") });
    const res = await req("POST", "/api/v1/ai/improve", "usr_nadia", body);
    expect((await res.json()) as { model: string }).toMatchObject({ model: "m/two:free" });
    expect(calls).toEqual(["m/one:free", "m/two:free"]);
    stub({ "m/one:free": reply(null), "m/two:free": reply("  ") });
    expect((await req("POST", "/api/v1/ai/improve", "usr_nadia", body)).status).toBe(502);
  });

  it("says so when no key is set, and rejects empty or huge text", async () => {
    const res = await req("POST", "/api/v1/ai/improve", "usr_nadia", body, env);
    expect(res.status).toBe(503);
    expect(((await res.json()) as { error: { details?: { notConfigured?: boolean } } }).error.details?.notConfigured).toBe(true);
    expect((await req("POST", "/api/v1/ai/improve", "usr_nadia", { text: "  " })).status).toBe(400);
    expect((await req("POST", "/api/v1/ai/improve", "usr_nadia", { text: "x".repeat(4001) })).status).toBe(400);
  });

  it("limits each person per hour", async () => {
    stub({ "m/one:free": reply("ok") });
    let last = 200;
    for (let i = 0; i < 41; i++) last = (await req("POST", "/api/v1/ai/improve", "usr_imran", body)).status;
    expect(last).toBe(429);
  });
});
