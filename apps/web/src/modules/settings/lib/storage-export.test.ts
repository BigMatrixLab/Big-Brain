import { describe, expect, it } from "vitest";
import type { FileManifestPage, FileManifestRow } from "@big-brain/types";
import { canExportFiles, FetchStatusError, readManifest, runExport, splitPath, URL_BATCH, type DirHandleLike, type ExportDeps, type ExportProgress } from "./storage-export";

function row(i: number, overrides: Partial<FileManifestRow> = {}): FileManifestRow {
  return {
    id: `f${i}`,
    filename: `file-${i}.pdf`,
    contentType: "application/pdf",
    sizeBytes: 10,
    sha256: null,
    module: "chat",
    bucket: "r2-main",
    r2Key: `chat/f${i}`,
    createdAt: "2026-01-01T00:00:00Z",
    uploadedBy: "usr_a",
    entity: null,
    project: null,
    path: `Chat/2026-01/f${i}-file-${i}.pdf`,
    ...overrides,
  };
}

/** An in-memory folder tree with the handle methods the export uses. */
class MemoryDir implements DirHandleLike {
  readonly dirs = new Map<string, MemoryDir>();
  readonly files = new Map<string, number>();
  async getDirectoryHandle(name: string, options?: { create?: boolean }): Promise<DirHandleLike> {
    const found = this.dirs.get(name);
    if (found) return found;
    if (!options?.create) throw Object.assign(new Error("missing"), { name: "NotFoundError" });
    const made = new MemoryDir();
    this.dirs.set(name, made);
    return made;
  }
  async getFileHandle(name: string, options?: { create?: boolean }) {
    if (!this.files.has(name) && !options?.create) throw Object.assign(new Error("missing"), { name: "NotFoundError" });
    return {
      getFile: async () => ({ size: this.files.get(name) ?? 0 }),
      createWritable: async () => {
        let size = 0;
        return {
          write: async (blob: Blob) => {
            size = blob.size;
          },
          close: async () => {
            this.files.set(name, size);
          },
        };
      },
    };
  }
  paths(prefix = ""): string[] {
    return [...this.files.keys()].map((f) => prefix + f).concat([...this.dirs].flatMap(([n, d]) => d.paths(`${prefix}${n}/`)));
  }
}

function deps(rows: FileManifestRow[], extra: Partial<ExportDeps> = {}) {
  const root = new MemoryDir();
  const calls = { pages: [] as (string | undefined)[], urls: [] as string[][], fetches: [] as string[] };
  const base: ExportDeps = {
    root,
    getPage: async (cursor) => {
      calls.pages.push(cursor);
      const from = cursor ? Number(cursor) : 0;
      const next = from + 4;
      return { rows: rows.slice(from, next), nextCursor: next < rows.length ? String(next) : null } satisfies FileManifestPage;
    },
    getUrls: async (ids) => {
      calls.urls.push(ids);
      return { urls: ids.map((id) => ({ id, url: `blob:${id}` })), expiresAt: "2099-01-01T00:00:00Z" };
    },
    fetchFile: async (url) => {
      calls.fetches.push(url);
      return new Blob([new Uint8Array(10)]);
    },
    ...extra,
  };
  return { base, root, calls };
}

describe("readManifest", () => {
  it("follows the cursor until it is null", async () => {
    const rows = Array.from({ length: 10 }, (_, i) => row(i));
    const { base, calls } = deps(rows);
    const seen: number[] = [];
    const result = await readManifest(base.getPage, { onPage: (n) => seen.push(n) });
    expect(result).toMatchObject({ complete: true });
    expect(result.rows).toHaveLength(10);
    expect(calls.pages).toEqual([undefined, "4", "8"]);
    expect(seen).toEqual([4, 8, 10]);
  });

  it("stops when aborted", async () => {
    const rows = Array.from({ length: 10 }, (_, i) => row(i));
    const controller = new AbortController();
    const { base } = deps(rows);
    const result = await readManifest(base.getPage, { onPage: () => controller.abort(), signal: controller.signal });
    expect(result.complete).toBe(false);
    expect(result.rows).toHaveLength(4);
  });
});

describe("runExport", () => {
  it("saves files into nested folders, asking for links 50 at a time", async () => {
    const rows = Array.from({ length: 120 }, (_, i) => row(i, i === 0 ? { path: "Library/Lab/MoU/বাংলা (v1).pdf" } : {}));
    const { base, root, calls } = deps(rows);
    const events: string[] = [];
    const progress: ExportProgress[] = [];
    const summary = await runExport({ ...base, onListRead: (n) => void events.push(`list ${n}`), onProgress: (p) => progress.push(p) });
    expect(summary).toEqual({ total: 120, saved: 120, skipped: 0, failed: [], cancelled: false });
    expect(calls.urls.map((u) => u.length)).toEqual([URL_BATCH, URL_BATCH, 20]);
    expect(events).toEqual(["list 120"]);
    expect(root.dirs.get("Library")?.dirs.get("Lab")?.dirs.get("MoU")?.files.has("বাংলা (v1).pdf")).toBe(true);
    expect(root.dirs.get("Chat")?.dirs.get("2026-01")?.files.size).toBe(119);
    const last = progress.at(-1);
    expect(last).toMatchObject({ phase: "saving", total: 120, done: 120 });
    expect(progress[0]).toMatchObject({ phase: "reading" });
  });

  it("skips files already saved with the same size and rewrites different sizes", async () => {
    const rows = [row(1), row(2), row(3)];
    const { base, root, calls } = deps(rows);
    const chat = await (await root.getDirectoryHandle("Chat", { create: true })).getDirectoryHandle("2026-01", { create: true });
    const month = chat as MemoryDir;
    month.files.set("f1-file-1.pdf", 10); // same size: skipped
    month.files.set("f2-file-2.pdf", 3); // different size: saved again
    const summary = await runExport(base);
    expect(summary).toMatchObject({ saved: 2, skipped: 1, failed: [] });
    expect(calls.fetches).toEqual(["blob:f2", "blob:f3"]);
    expect(month.files.get("f2-file-2.pdf")).toBe(10);
    const again = await runExport(base);
    expect(again).toMatchObject({ saved: 0, skipped: 3 });
  });

  it("asks for a batch's links once more after a 403 and tries the file again", async () => {
    const rows = [row(1), row(2)];
    let issued = 0;
    const { base, calls } = deps(rows, {
      getUrls: async (ids) => ({ urls: ids.map((id) => ({ id, url: `gen${issued}:${id}` })), expiresAt: "x" }),
      fetchFile: async (url) => {
        if (url.startsWith("gen0:")) throw new FetchStatusError(403);
        calls.fetches.push(url);
        return new Blob([new Uint8Array(10)]);
      },
    });
    const original = base.getUrls;
    base.getUrls = async (ids) => {
      const result = await original(ids);
      issued += 1;
      return result;
    };
    const summary = await runExport(base);
    expect(summary).toMatchObject({ saved: 2, failed: [] });
    expect(calls.fetches).toEqual(["gen1:f1", "gen1:f2"]);
    expect(issued).toBe(2); // one refresh for the whole batch
  });

  it("reports failures with the reason and keeps going", async () => {
    const rows = [row(1), row(2), row(3), row(4, { path: "Chat/../escape.pdf" })];
    const { base } = deps(rows, {
      getUrls: async (ids) => ({ urls: ids.filter((id) => id !== "f3").map((id) => ({ id, url: `blob:${id}` })), expiresAt: "x" }),
      fetchFile: async (url) => {
        if (url === "blob:f2") throw new FetchStatusError(500);
        return new Blob([new Uint8Array(10)]);
      },
    });
    const summary = await runExport(base);
    expect(summary.saved).toBe(1);
    expect(summary.failed).toEqual([
      { path: "Chat/2026-01/f2-file-2.pdf", reason: "The download failed with status 500." },
      { path: "Chat/2026-01/f3-file-3.pdf", reason: "The server has no link for this file." },
      { path: "Chat/../escape.pdf", reason: "The path is not safe to write." },
    ]);
  });

  it("marks a whole batch failed when the links cannot be fetched", async () => {
    const { base } = deps([row(1), row(2)], { getUrls: async () => Promise.reject(new Error("Offline")) });
    const summary = await runExport(base);
    expect(summary.failed.map((f) => f.reason)).toEqual(["Offline", "Offline"]);
  });

  it("stops after the current file when cancelled", async () => {
    const rows = Array.from({ length: 10 }, (_, i) => row(i));
    const controller = new AbortController();
    const { base } = deps(rows, {
      signal: controller.signal,
      fetchFile: async () => {
        controller.abort(); // pressed Cancel while this file downloads
        return new Blob([new Uint8Array(10)]);
      },
    });
    const summary = await runExport(base);
    expect(summary).toMatchObject({ saved: 1, cancelled: true, total: 10 });
  });

  it("does not start saving when cancelled while reading the list", async () => {
    const controller = new AbortController();
    let started = false;
    const { base } = deps(Array.from({ length: 10 }, (_, i) => row(i)), { signal: controller.signal, onProgress: () => controller.abort(), onListRead: () => void (started = true) });
    const summary = await runExport(base);
    expect(summary.cancelled).toBe(true);
    expect(started).toBe(false);
    expect(summary.saved).toBe(0);
  });
});

describe("helpers", () => {
  it("splits paths and refuses traversal", () => {
    expect(splitPath("Library/Both/MoU/a (v1).pdf")).toEqual(["Library", "Both", "MoU", "a (v1).pdf"]);
    expect(() => splitPath("a/../b")).toThrow();
    expect(() => splitPath("")).toThrow();
  });

  it("needs the picker and a fine pointer", () => {
    const picker = () => undefined;
    expect(canExportFiles({})).toBe(false);
    expect(canExportFiles({ showDirectoryPicker: picker, matchMedia: () => ({ matches: false }) })).toBe(true);
    expect(canExportFiles({ showDirectoryPicker: picker, matchMedia: () => ({ matches: true }) })).toBe(false);
    expect(canExportFiles({ showDirectoryPicker: picker })).toBe(true);
  });
});
