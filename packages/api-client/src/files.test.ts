import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createApiClient } from "./client";
import { putBlob } from "./http";
import { uploadFile } from "./files";
import { bindHttp } from "./http";
import { resetMockSettings, setMockSettings } from "./mock/scenario";
import { resetMockProjects } from "./modules/projects";

interface Call {
  url: string;
  method: string;
  body: unknown;
  credentials?: string;
}

/** A fake API: records calls and answers the shared file routes. */
function fakeApi(options: { putStatus?: number } = {}) {
  const calls: Call[] = [];
  const fetchFn = (async (input: URL | string, init: RequestInit & { credentials?: string } = {}) => {
    const url = String(input);
    calls.push({ url, method: init.method ?? "GET", body: init.body, credentials: init.credentials });
    const json = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json" } });
    if (url.endsWith("/v1/files/upload-url")) return json({ fileId: "fil_1", uploadUrl: "https://files.test/api/v1/files/fil_1/blob?exp=1&sig=abc", expiresAt: "2030-01-01T00:00:00Z" });
    if (url.includes("/blob")) return init.method === "PUT" ? new Response(null, { status: options.putStatus ?? 200 }) : new Response("bytes");
    if (url.endsWith("/v1/files/fil_1/url?download=1")) return json({ url: "https://files.test/api/v1/files/fil_1/blob?exp=2&sig=def&download=1", expiresAt: "2030-01-01T00:00:00Z" });
    if (url.endsWith("/v1/files/fil_1/url")) return json({ url: "https://files.test/api/v1/files/fil_1/blob?exp=2&sig=def", expiresAt: "2030-01-01T00:00:00Z" });
    if (url.endsWith("/v1/cards/SCR-1/attachments")) return json({ id: "crd_1" }, 201);
    return json({ error: { code: "not_found", message: "No such route." } }, 404);
  }) as unknown as typeof fetch;
  return { calls, fetchFn };
}

describe("putBlob", () => {
  it("PUTs the raw bytes without credentials", async () => {
    const { calls, fetchFn } = fakeApi();
    const blob = new Blob(["hello"], { type: "text/plain" });
    await putBlob({ fetch: fetchFn }, "https://files.test/up/blob?sig=1", blob);
    expect(calls).toHaveLength(1);
    expect(calls[0]).toMatchObject({ method: "PUT", body: blob });
    expect(calls[0]?.credentials).toBeUndefined();
  });

  it("turns a failed or unreachable upload into an ApiError", async () => {
    const bad = fakeApi({ putStatus: 500 });
    await expect(putBlob({ fetch: bad.fetchFn }, "https://files.test/blob", new Blob(["x"]))).rejects.toMatchObject({ code: "network_error" });
    const gone = fakeApi({ putStatus: 404 });
    await expect(putBlob({ fetch: gone.fetchFn }, "https://files.test/blob", new Blob(["x"]))).rejects.toMatchObject({ code: "not_found" });
    const offline = (async () => {
      throw new TypeError("Failed to fetch");
    }) as unknown as typeof fetch;
    await expect(putBlob({ fetch: offline }, "https://files.test/blob", new Blob(["x"]))).rejects.toMatchObject({ code: "network_error", status: 0 });
  });
});

describe("uploadFile (http)", () => {
  it("asks for an upload URL with the file's details, then PUTs the bytes", async () => {
    const { calls, fetchFn } = fakeApi();
    const http = bindHttp({ baseUrl: "https://api.test/api", fetch: fetchFn });
    const blob = new Blob(["abc"], { type: "image/png" });
    const fileId = await uploadFile(http, blob, { name: "a.png", ownerModule: "card" });
    expect(fileId).toBe("fil_1");
    expect(calls[0]?.url).toBe("https://api.test/api/v1/files/upload-url");
    expect(JSON.parse(String(calls[0]?.body))).toEqual({ fileName: "a.png", contentType: "image/png", size: 3, ownerModule: "card" });
    expect(calls[1]).toMatchObject({ url: "https://files.test/api/v1/files/fil_1/blob?exp=1&sig=abc", method: "PUT", body: blob });
  });
});

describe("http client with files", () => {
  it("uploads before the card attachment, and never puts the Blob in JSON", async () => {
    const { calls, fetchFn } = fakeApi();
    const api = createApiClient({ mode: "http", baseUrl: "https://api.test/api", fetch: fetchFn });
    await api.projects.addAttachment("SCR-1", { name: "a.png", sizeBytes: 3, mimeType: "image/png", file: new Blob(["abc"], { type: "image/png" }) });
    expect(calls.map((c) => c.method)).toEqual(["POST", "PUT", "POST"]);
    expect(JSON.parse(String(calls[2]?.body))).toEqual({ name: "a.png", sizeBytes: 3, mimeType: "image/png", fileId: "fil_1" });
  });

  it("fetches a short-lived download URL", async () => {
    const { fetchFn } = fakeApi();
    const api = createApiClient({ mode: "http", baseUrl: "https://api.test/api", fetch: fetchFn });
    await expect(api.files.url("fil_1")).resolves.toContain("sig=def");
  });

  it("asks for a save link with download: true", async () => {
    const { fetchFn, calls } = fakeApi();
    const api = createApiClient({ mode: "http", baseUrl: "https://api.test/api", fetch: fetchFn });
    await expect(api.files.url("fil_1", { download: true })).resolves.toContain("download=1");
    expect(calls[0]?.url).toBe("https://api.test/api/v1/files/fil_1/url?download=1");
    await api.documents.uploadFileUrl("upl_1", { download: true }).catch(() => undefined);
    await api.documents.libraryFileUrl("fil_2", { download: true }).catch(() => undefined);
    await api.documents.storedFileUrl("fil_3", { download: true }).catch(() => undefined);
    expect(calls.slice(1).map((c) => c.url)).toEqual([
      "https://api.test/api/v1/documents/uploads/upl_1/url?download=1",
      "https://api.test/api/v1/library/files/fil_2/url?download=1",
      "https://api.test/api/v1/storage/files/fil_3/url?download=1",
    ]);
  });
});

describe("mock files", () => {
  beforeEach(() => {
    resetMockProjects();
    setMockSettings({ scenario: "normal", delayMs: 0, viewerId: "usr_misbah" });
    let n = 0;
    globalThis.URL.createObjectURL = () => `blob:mock-${++n}`;
  });
  afterEach(() => resetMockSettings());

  it("keeps an attached file in memory and opens it through an object URL", async () => {
    const api = createApiClient({ mode: "mock" });
    const card = await api.projects.addAttachment("SCR-33", { name: "n.txt", sizeBytes: 3, mimeType: "text/plain", file: new Blob(["abc"]) });
    const added = card.attachments.at(-1);
    expect(added?.fileId).toBeTruthy();
    expect(JSON.stringify(card)).not.toContain("Blob");
    await expect(api.files.url(added?.fileId ?? "")).resolves.toMatch(/^blob:/);
  });

  it("says plainly when a sample file has no content", async () => {
    const api = createApiClient({ mode: "mock" });
    await expect(api.files.url("att_seed")).rejects.toMatchObject({ code: "not_found", message: expect.stringContaining("real server") });
  });

  it("saves a placeholder for a sample file with no content when asked to download", async () => {
    const api = createApiClient({ mode: "mock" });
    await expect(api.files.url("att_seed", { download: true })).resolves.toMatch(/^blob:/);
  });
});
