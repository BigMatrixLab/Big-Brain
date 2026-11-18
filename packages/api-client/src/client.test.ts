import { afterEach, describe, expect, it } from "vitest";
import { createApiClient } from "./client";
import { ApiError } from "./errors";
import { resetMockSettings, setMockSettings } from "./mock/scenario";

const api = createApiClient({ mode: "mock" });

afterEach(() => resetMockSettings());

describe("mock mode", () => {
  it("returns fixtures in the normal scenario", async () => {
    setMockSettings({ scenario: "normal", delayMs: 0 });
    const people = await api.people.list();
    expect(people.length).toBeGreaterThan(0);
    expect(people.every((p) => p.email.endsWith("@big-matrix.com"))).toBe(true);
  });

  it("returns empty lists in the empty scenario", async () => {
    setMockSettings({ scenario: "empty", delayMs: 0 });
    await expect(api.people.list()).resolves.toEqual([]);
    await expect(api.people.entities()).resolves.toEqual([]);
  });

  it("throws an ApiError in the error scenario", async () => {
    setMockSettings({ scenario: "error", delayMs: 0 });
    await expect(api.people.list()).rejects.toBeInstanceOf(ApiError);
    await expect(api.people.list()).rejects.toMatchObject({ code: "server_error", status: 500 });
  });

  it("returns copies, so callers cannot change the fixtures", async () => {
    setMockSettings({ scenario: "normal", delayMs: 0 });
    const first = await api.people.list();
    first[0]!.name = "Changed";
    const second = await api.people.list();
    expect(second[0]!.name).not.toBe("Changed");
  });

  it("waits for the configured delay", async () => {
    setMockSettings({ scenario: "normal", delayMs: 50 });
    const started = Date.now();
    await api.people.entities();
    expect(Date.now() - started).toBeGreaterThanOrEqual(45);
  });
});

describe("http mode", () => {
  it("turns the shared error format into an ApiError", async () => {
    const fakeFetch = (async () =>
      new Response(JSON.stringify({ error: { code: "forbidden", message: "Only Superadmins can see this." } }), {
        status: 403,
      })) as typeof fetch;
    const http = createApiClient({ mode: "http", baseUrl: "https://api.example.test", fetch: fakeFetch });
    await expect(http.people.list()).rejects.toMatchObject({ code: "forbidden", status: 403 });
  });

  it("reports a network failure as network_error", async () => {
    const failingFetch = (async () => {
      throw new TypeError("Failed to fetch");
    }) as typeof fetch;
    const http = createApiClient({ mode: "http", baseUrl: "https://api.example.test", fetch: failingFetch });
    await expect(http.people.list()).rejects.toMatchObject({ code: "network_error" });
  });
});

describe("http base URL", () => {
  function recorder() {
    const seen: string[] = [];
    const fakeFetch = (async (url: URL, init?: RequestInit) => {
      seen.push(`${init?.method ?? "GET"} ${url.toString()}`);
      return new Response(JSON.stringify({ items: [], codes: [] }), { status: 200 });
    }) as unknown as typeof fetch;
    return { seen, fakeFetch };
  }

  it("keeps the /api prefix of the base URL for /v1 and /auth paths", async () => {
    const { seen, fakeFetch } = recorder();
    const http = createApiClient({ mode: "http", baseUrl: "https://brain.example.test/api", fetch: fakeFetch });
    await http.projects.list();
    await http.auth.regenerateRecoveryCodes();
    await http.chat.pin("msg_1", false);
    await http.auth.getInvite("secret-token");
    expect(seen).toEqual([
      "GET https://brain.example.test/api/v1/projects",
      "POST https://brain.example.test/api/auth/two-factor/recovery-codes",
      "DELETE https://brain.example.test/api/v1/messages/msg_1/pin",
      "POST https://brain.example.test/api/v1/invites/check",
    ]);
  });

  it("accepts a trailing slash on the base URL", async () => {
    const { seen, fakeFetch } = recorder();
    const http = createApiClient({ mode: "http", baseUrl: "https://brain.example.test/api/", fetch: fakeFetch });
    await http.auth.checkResetToken("t");
    expect(seen).toEqual(["POST https://brain.example.test/api/auth/reset-password/check"]);
  });
});
