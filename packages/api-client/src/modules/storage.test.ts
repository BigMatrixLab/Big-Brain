import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createApiClient } from "../client";
import { resetMockSettings, setMockSettings } from "../mock/scenario";
import { mockManifestRows, mockStorageLog, resetMockStorage, setMockStorageBytes } from "./storage";

const GB = 1024 ** 3;
const storage = createApiClient({ mode: "mock" }).storage;

beforeEach(() => {
  resetMockStorage();
  setMockSettings({ scenario: "normal", delayMs: 0, viewerId: "usr_tanvir" });
});
afterEach(() => resetMockSettings());

describe("storage mock: permissions", () => {
  it.each(["usr_farhan", "usr_misbah"])("refuses %s", async (viewerId) => {
    setMockSettings({ viewerId });
    await expect(storage.usage()).rejects.toMatchObject({ code: "forbidden" });
    await expect(storage.manifest()).rejects.toMatchObject({ code: "forbidden" });
    await expect(storage.urls(["fil_00001"])).rejects.toMatchObject({ code: "forbidden" });
    await expect(storage.logEvent({ kind: "list_downloaded", fileCount: 1 })).rejects.toMatchObject({ code: "forbidden" });
  });
});

describe("storage mock: usage", () => {
  it("reports about 3.4 GB of 10 GB, largest module first", async () => {
    const usage = await storage.usage();
    expect(usage.limitBytes).toBe(10 * GB);
    expect(usage.warnBytes).toBe(8 * GB);
    expect(usage.totalBytes / GB).toBeGreaterThan(3.3);
    expect(usage.totalBytes / GB).toBeLessThan(3.5);
    expect(usage.byModule.map((m) => m.module)).toEqual(expect.arrayContaining(["chat", "card", "expense", "document", "person_file", "fund_call", "leave", "library"]));
    const bytes = usage.byModule.map((m) => m.bytes);
    expect(bytes).toEqual([...bytes].sort((a, b) => b - a));
    expect(usage.byModule.reduce((n, m) => n + m.bytes, 0)).toBe(usage.totalBytes);
    expect(usage.byModule.reduce((n, m) => n + m.files, 0)).toBe(mockManifestRows().length);
  });

  it("scales to an override so the warning can be shown", async () => {
    setMockStorageBytes(9 * GB);
    const usage = await storage.usage();
    expect(Math.abs(usage.totalBytes - 9 * GB)).toBeLessThan(10);
    expect(usage.totalBytes).toBeGreaterThan(usage.warnBytes);
  });
});

describe("storage mock: manifest", () => {
  it("pages 500 rows at a time until the cursor is null", async () => {
    const pages = [];
    let cursor: string | undefined;
    do {
      const page = await storage.manifest(cursor);
      pages.push(page);
      cursor = page.nextCursor ?? undefined;
    } while (cursor);
    expect(pages.map((p) => p.rows.length)).toEqual([500, 500, 214]);
    const rows = pages.flatMap((p) => p.rows);
    expect(new Set(rows.map((r) => r.id)).size).toBe(rows.length);
    expect(new Set(rows.map((r) => r.path)).size).toBe(rows.length);
    const times = rows.map((r) => r.createdAt);
    expect(times).toEqual([...times].sort());
  });

  it("uses the API's path formats", async () => {
    const rows = mockManifestRows();
    const library = rows.filter((r) => r.module === "library");
    expect(library.length).toBeGreaterThan(20);
    for (const r of library) {
      expect(r.path).toMatch(/^Library\/(Company|Lab|Both)\/[^/]+\/.+ \(v\d+\)\.[a-z]+$/);
      expect(r.entity).toMatch(/^(Company|Lab|Both)$/);
    }
    const other = rows.find((r) => r.module === "chat");
    expect(other?.path).toMatch(/^Chat\/\d{4}-\d{2}\/fil_\d{5}-.+$/);
    expect(other?.entity).toBeNull();
  });

  it("rejects a bad cursor", async () => {
    await expect(storage.manifest("abc")).rejects.toMatchObject({ code: "invalid_input" });
  });
});

describe("storage mock: urls and events", () => {
  it("returns a link whose bytes match sizeBytes, and leaves unknown ids out", async () => {
    const rows = mockManifestRows().slice(0, 25);
    const { urls, expiresAt } = await storage.urls([...rows.map((r) => r.id), "fil_missing"]);
    expect(urls).toHaveLength(25);
    expect(Date.parse(expiresAt)).toBeGreaterThan(Date.now());
    for (const row of rows) {
      const link = urls.find((u) => u.id === row.id);
      const blob = await (await fetch(link?.url ?? "")).blob();
      expect(blob.size).toBe(row.sizeBytes);
    }
  });

  it("refuses more than 50 ids and an empty list", async () => {
    await expect(storage.urls([])).rejects.toMatchObject({ code: "invalid_input" });
    await expect(storage.urls(Array.from({ length: 51 }, (_, i) => `f${i}`))).rejects.toMatchObject({ code: "invalid_input" });
  });

  it("records events", async () => {
    await storage.logEvent({ kind: "export_started", fileCount: 1214 });
    expect(mockStorageLog.events).toEqual([{ kind: "export_started", fileCount: 1214 }]);
  });
});
