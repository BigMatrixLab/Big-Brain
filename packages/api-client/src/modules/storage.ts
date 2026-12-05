import type { FileExportEventBody, FileManifestPage, FileManifestRow, FileUrls, StorageUsage } from "@big-brain/types";
import {
  fileExportEventBody,
  fileManifestQuery,
  fileUrlsBody,
  // Relative until @big-brain/validation is a dependency of this package.
} from "../../../validation/src/storage";
import { dhakaDayKey } from "@big-brain/shared";
import type { Http } from "../http";
import { qs } from "../http";
import { blobUrl, rememberBlob } from "../mock/blobs";
import { FIXTURE_NOW } from "../mock/fixtures";
import { invalid, mockRead, mockWrite, nowIso, requireLevel } from "../mock/transport";

/** Storage meter and file export, Superadmin only (docs/07-api/README.md, "Admin: storage"). */
export interface StorageApi {
  usage(): Promise<StorageUsage>;
  /** 500 rows a page; pass the previous page's `nextCursor`. */
  manifest(cursor?: string): Promise<FileManifestPage>;
  /** Signed download links (with dl=1) for up to 50 files. */
  urls(fileIds: string[]): Promise<FileUrls>;
  /** Records that the file list was saved or an export started. */
  logEvent(event: FileExportEventBody): Promise<void>;
}

// ---------- HTTP ----------

export function httpStorageApi(http: Http): StorageApi {
  return {
    usage: () => http.get("/v1/admin/storage"),
    manifest: (cursor) => http.get(`/v1/admin/files/manifest${qs({ cursor })}`),
    urls: (fileIds) => http.post("/v1/admin/files/urls", { fileIds }),
    logEvent: async (event) => {
      await http.post("/v1/admin/files/events", event);
    },
  };
}

// ---------- Mock ----------

const GB = 1024 * 1024 * 1024;
const LIMIT_BYTES = 10 * GB;
const WARN_BYTES = 8 * GB;
const PAGE_SIZE = 500;
const MANIFEST_ROWS = 1214;
const URL_TTL_MS = 5 * 60 * 1000;

/**
 * The mock reports about 3.4 GB used. To see the warning state, set the total
 * from a unit test with `setMockStorageBytes(9 * 1024 ** 3)`, or in a browser
 * with `localStorage.setItem("bb.mock.storageBytes", String(9 * 1024 ** 3))`
 * before the page loads (the e2e specs do the latter). The by-module split
 * scales to the total, and the file counts stay the same.
 */
export const MOCK_STORAGE_KEY = "bb.mock.storageBytes";

let override: number | null = null;

/** Sets (or, with null, clears) the total the mock reports. In memory only; the localStorage key works across page loads. */
export function setMockStorageBytes(total: number | null): void {
  override = total;
}

/** Bytes and file counts by module in the default fixture: about 3.4 GB in 1,214 files. */
const BASE_USAGE: Array<{ module: string; bytes: number; files: number }> = [
  { module: "chat", bytes: Math.round(1.18 * GB), files: 400 },
  { module: "card", bytes: Math.round(0.72 * GB), files: 250 },
  { module: "expense", bytes: Math.round(0.55 * GB), files: 200 },
  { module: "document", bytes: Math.round(0.44 * GB), files: 120 },
  { module: "library", bytes: Math.round(0.28 * GB), files: 60 },
  { module: "person_file", bytes: Math.round(0.14 * GB), files: 90 },
  { module: "fund_call", bytes: Math.round(0.07 * GB), files: 50 },
  { module: "leave", bytes: Math.round(0.02 * GB), files: 44 },
];

function storedOverride(): number | null {
  const store = (globalThis as { localStorage?: { getItem(key: string): string | null } }).localStorage;
  try {
    const raw = store?.getItem(MOCK_STORAGE_KEY);
    const value = raw === null || raw === undefined ? NaN : Number(raw);
    return Number.isFinite(value) && value >= 0 ? value : null;
  } catch {
    return null;
  }
}

function usage(): StorageUsage {
  const base = BASE_USAGE.reduce((sum, m) => sum + m.bytes, 0);
  const total = override ?? storedOverride() ?? base;
  const scale = total / base;
  const byModule = BASE_USAGE.map((m) => ({ ...m, bytes: Math.round(m.bytes * scale) })).sort((a, b) => b.bytes - a.bytes);
  return { totalBytes: byModule.reduce((sum, m) => sum + m.bytes, 0), byModule, limitBytes: LIMIT_BYTES, warnBytes: WARN_BYTES };
}

/** Folder names the export uses for each module (docs/07-api: `<Module>/<yyyy-mm>/<id>-<filename>`). */
const FOLDER: Record<string, string> = {
  chat: "Chat",
  card: "Projects",
  expense: "Expenses",
  document: "Documents",
  person_file: "People",
  fund_call: "Fund tracker",
  leave: "Leave",
};

const CATEGORIES = ["MoU", "NDA", "Contract", "Funding application", "Funding document", "Disbursement form", "Invoice", "Other"];
const ENTITIES = ["Company", "Lab", "Both"];
const TITLES = ["Pathao NDA", "Scriptor contract", "Grant application", "Partner MoU", "Tranche 1 form", "Supplier invoice", "বাংলা চুক্তি"];
const EXTENSIONS = ["pdf", "png", "jpg", "docx", "xlsx"];
const TYPES: Record<string, string> = {
  pdf: "application/pdf",
  png: "image/png",
  jpg: "image/jpeg",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
};
const UPLOADERS = ["usr_tanvir", "usr_farhan", "usr_rafi", "usr_misbah", "usr_nadia", "usr_ayesha"];

/** Small deterministic generator so the same rows come back every time. */
function seeded(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 2 ** 32;
  };
}

let rowsCache: FileManifestRow[] | null = null;

/** About 1,200 rows, oldest first. Every row's `sizeBytes` is the size of the blob that `urls` serves for it. */
export function mockManifestRows(): FileManifestRow[] {
  if (rowsCache) return rowsCache;
  const random = seeded(2026);
  const modules = BASE_USAGE.flatMap((m) => Array.from({ length: m.files }, () => m.module));
  for (let i = modules.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1));
    [modules[i], modules[j]] = [modules[j] as string, modules[i] as string];
  }
  const start = Date.parse("2026-01-05T04:00:00Z");
  const step = (Date.parse(FIXTURE_NOW) - start) / MANIFEST_ROWS;
  let libraryCount = 0;
  rowsCache = modules.slice(0, MANIFEST_ROWS).map((module, i) => {
    const id = `fil_${String(i + 1).padStart(5, "0")}`;
    const createdAt = new Date(start + i * step).toISOString();
    const ext = EXTENSIONS[Math.floor(random() * EXTENSIONS.length)] as string;
    const sizeBytes = 32 + Math.floor(random() * 220);
    const base = { id, contentType: TYPES[ext] as string, sizeBytes, sha256: random() < 0.9 ? id.padEnd(64, "0") : null, module, bucket: "r2-main", r2Key: `${module}/${id}`, createdAt, uploadedBy: UPLOADERS[Math.floor(random() * UPLOADERS.length)] as string };
    if (module === "library") {
      libraryCount += 1;
      const entity = ENTITIES[Math.floor(random() * ENTITIES.length)] as string;
      const category = CATEGORIES[Math.floor(random() * CATEGORIES.length)] as string;
      const title = `${TITLES[Math.floor(random() * TITLES.length)]} ${libraryCount}`;
      const version = 1 + Math.floor(random() * 3);
      return { ...base, filename: `${title}.${ext}`, entity, project: random() < 0.4 ? "Scriptor" : null, path: `Library/${entity}/${category}/${title} (v${version}).${ext}` };
    }
    const filename = `${module.replace("_", "-")}-${i + 1}.${ext}`;
    return { ...base, filename, entity: null, project: null, path: `${FOLDER[module] ?? "Other"}/${dhakaDayKey(createdAt).slice(0, 7)}/${id}-${filename}` };
  });
  return rowsCache;
}

/** Cursor is the index of the next row, as text. */
function manifestPage(cursor: string | undefined): FileManifestPage {
  const all = mockManifestRows();
  const from = cursor === undefined ? 0 : Number(cursor);
  if (!Number.isInteger(from) || from < 0 || from > all.length) invalid("That page cursor is not valid.");
  const next = from + PAGE_SIZE;
  return { rows: all.slice(from, next), nextCursor: next < all.length ? String(next) : null };
}

/** Counts of calls the mock has recorded, for tests: what was logged and how many urls calls ran. */
export const mockStorageLog: { events: FileExportEventBody[]; urlCalls: number } = { events: [], urlCalls: 0 };

export function resetMockStorage(): void {
  override = null;
  mockStorageLog.events = [];
  mockStorageLog.urlCalls = 0;
}

export function mockStorageApi(): StorageApi {
  const guard = () => requireLevel("superadmin", "Only Superadmins can see storage and export files.");
  return {
    usage: () =>
      mockRead(() => {
        guard();
        return usage();
      }),
    manifest: (cursor) =>
      mockRead(() => {
        guard();
        const parsed = fileManifestQuery.safeParse({ cursor });
        if (!parsed.success) invalid("That page cursor is not valid.");
        return manifestPage(parsed.data.cursor);
      }),
    urls: (fileIds) =>
      mockWrite(() => {
        guard();
        const parsed = fileUrlsBody.safeParse({ fileIds });
        if (!parsed.success) invalid(parsed.error.issues[0]?.message ?? "Send up to 50 file ids at a time.");
        mockStorageLog.urlCalls += 1;
        const byId = new Map(mockManifestRows().map((r) => [r.id, r]));
        const urls: FileUrls["urls"] = [];
        for (const id of parsed.data.fileIds) {
          const row = byId.get(id);
          if (!row) continue; // unknown ids are left out
          const bytes = new Uint8Array(row.sizeBytes).fill(65 + (row.sizeBytes % 26));
          const key = rememberBlob(new Blob([bytes], { type: row.contentType }), `storage_${id}`);
          urls.push({ id, url: blobUrl(key) });
        }
        return { urls, expiresAt: new Date(Date.parse(nowIso()) + URL_TTL_MS).toISOString() };
      }),
    logEvent: (event) =>
      mockWrite(() => {
        guard();
        const parsed = fileExportEventBody.safeParse(event);
        if (!parsed.success) invalid("Send a kind and a file count.");
        mockStorageLog.events.push(parsed.data);
      }),
  };
}
