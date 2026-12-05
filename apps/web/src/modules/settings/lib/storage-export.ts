import type { FileManifestPage, FileManifestRow, FileUrls } from "@big-brain/types";

/** Files per signed-URL request (the API's limit). */
export const URL_BATCH = 50;

/** A download that came back with an HTTP error status. */
export class FetchStatusError extends Error {
  constructor(readonly status: number) {
    super(`The download failed with status ${status}.`);
    this.name = "FetchStatusError";
  }
}

/** The part of a writable file the export uses (FileSystemWritableFileStream). */
export interface WritableLike {
  write(data: Blob): Promise<void>;
  close(): Promise<void>;
  abort?(): Promise<void>;
}

export interface FileHandleLike {
  getFile(): Promise<{ size: number }>;
  createWritable(): Promise<WritableLike>;
}

/** The part of a folder handle the export uses (FileSystemDirectoryHandle). */
export interface DirHandleLike {
  getDirectoryHandle(name: string, options?: { create?: boolean }): Promise<DirHandleLike>;
  getFileHandle(name: string, options?: { create?: boolean }): Promise<FileHandleLike>;
}

export interface FailedFile {
  path: string;
  reason: string;
}

export interface ExportSummary {
  total: number;
  saved: number;
  skipped: number;
  failed: FailedFile[];
  cancelled: boolean;
}

export type ExportProgress =
  | { phase: "reading"; rowsRead: number }
  | { phase: "saving"; total: number; done: number; saved: number; skipped: number; failed: number; currentPath: string };

export interface ExportDeps {
  getPage(cursor?: string): Promise<FileManifestPage>;
  getUrls(fileIds: string[]): Promise<FileUrls>;
  /** Fetches the link as given. Throws FetchStatusError for a non-2xx answer. */
  fetchFile(url: string): Promise<Blob>;
  root: DirHandleLike;
  onProgress?(progress: ExportProgress): void;
  /** Called once the whole file list is read and before the first file is saved. */
  onListRead?(total: number): void | Promise<void>;
  signal?: AbortSignal;
}

/** Reads every page of the manifest. Stops early, returning what it has, when `signal` aborts. */
export async function readManifest(
  getPage: ExportDeps["getPage"],
  options: { onPage?: (rowsRead: number) => void; signal?: AbortSignal } = {},
): Promise<{ rows: FileManifestRow[]; complete: boolean }> {
  const rows: FileManifestRow[] = [];
  let cursor: string | undefined;
  for (;;) {
    if (options.signal?.aborted) return { rows, complete: false };
    const page = await getPage(cursor);
    rows.push(...page.rows);
    options.onPage?.(rows.length);
    if (page.nextCursor === null) return { rows, complete: true };
    cursor = page.nextCursor;
  }
}

/** Folder names and the file name from a path, refusing anything that could leave the chosen folder. */
export function splitPath(path: string): string[] {
  const parts = path.split("/").filter((part) => part !== "");
  if (parts.length === 0 || parts.some((part) => part === "." || part === "..")) throw new Error("The path is not safe to write.");
  return parts;
}

const isNotFound = (error: unknown) => error instanceof Error && error.name === "NotFoundError";
const reasonOf = (error: unknown) => (error instanceof Error && error.message ? error.message : "Something went wrong.");

async function existingSize(dir: DirHandleLike, name: string): Promise<number | null> {
  try {
    return (await (await dir.getFileHandle(name)).getFile()).size;
  } catch (error) {
    if (isNotFound(error)) return null;
    throw error;
  }
}

/** True when the file is already there with the same size. */
async function alreadySaved(root: DirHandleLike, parts: string[], sizeBytes: number): Promise<boolean> {
  let dir = root;
  for (const part of parts.slice(0, -1)) {
    try {
      dir = await dir.getDirectoryHandle(part);
    } catch (error) {
      if (isNotFound(error)) return false;
      throw error;
    }
  }
  return (await existingSize(dir, parts[parts.length - 1] as string)) === sizeBytes;
}

async function writeFile(root: DirHandleLike, parts: string[], blob: Blob): Promise<void> {
  let dir = root;
  for (const part of parts.slice(0, -1)) dir = await dir.getDirectoryHandle(part, { create: true });
  const handle = await dir.getFileHandle(parts[parts.length - 1] as string, { create: true });
  const writable = await handle.createWritable();
  try {
    await writable.write(blob);
    await writable.close();
  } catch (error) {
    await writable.abort?.().catch(() => undefined);
    throw error;
  }
}

/**
 * Saves every file in the manifest into `root`, one at a time, at the row's `path`.
 *
 * - Reads the whole file list first, then calls `onListRead(total)`.
 * - Asks for signed links 50 at a time, right before using them. A 403 or 404 on a download asks for that
 *   batch's links once more (they may have expired) and tries the file again.
 * - Skips a file that already exists with the same size.
 * - On abort, finishes the file in hand and stops. Nothing here throws for a single file; failures go in the summary.
 */
export async function runExport(deps: ExportDeps): Promise<ExportSummary> {
  const { signal, root } = deps;
  const { rows, complete } = await readManifest(deps.getPage, { onPage: (rowsRead) => deps.onProgress?.({ phase: "reading", rowsRead }), signal });
  const summary: ExportSummary = { total: rows.length, saved: 0, skipped: 0, failed: [], cancelled: !complete };
  if (!complete) return summary;
  await deps.onListRead?.(rows.length);

  let done = 0;
  const report = (currentPath: string) =>
    deps.onProgress?.({ phase: "saving", total: rows.length, done, saved: summary.saved, skipped: summary.skipped, failed: summary.failed.length, currentPath });
  report("");

  for (let from = 0; from < rows.length; from += URL_BATCH) {
    if (signal?.aborted) {
      summary.cancelled = true;
      return summary;
    }
    const batch = rows.slice(from, from + URL_BATCH);
    let urls = new Map<string, string>();
    let urlError: string | null = null;
    let refreshed = false;
    const loadUrls = async () => {
      try {
        urls = new Map((await deps.getUrls(batch.map((row) => row.id))).urls.map((entry) => [entry.id, entry.url]));
        urlError = null;
      } catch (error) {
        urlError = reasonOf(error);
      }
    };
    await loadUrls();

    for (const row of batch) {
      if (signal?.aborted) {
        summary.cancelled = true;
        return summary;
      }
      report(row.path);
      try {
        const parts = splitPath(row.path);
        if (await alreadySaved(root, parts, row.sizeBytes)) {
          summary.skipped += 1;
        } else {
          let url = urls.get(row.id);
          if (!url) throw new Error(urlError ?? "The server has no link for this file.");
          let blob: Blob;
          try {
            blob = await deps.fetchFile(url);
          } catch (error) {
            const expired = error instanceof FetchStatusError && (error.status === 403 || error.status === 404);
            if (!expired || refreshed) throw error;
            refreshed = true;
            await loadUrls();
            url = urls.get(row.id);
            if (!url) throw new Error(urlError ?? "The server has no link for this file.");
            blob = await deps.fetchFile(url);
          }
          await writeFile(root, parts, blob);
          summary.saved += 1;
        }
      } catch (error) {
        summary.failed.push({ path: row.path, reason: reasonOf(error) });
      }
      done += 1;
    }
  }
  report("");
  return summary;
}

/** True where `showDirectoryPicker` exists and the main pointer is not coarse (a phone or tablet). */
export function canExportFiles(win: { showDirectoryPicker?: unknown; matchMedia?: (query: string) => { matches: boolean } }): boolean {
  if (typeof win.showDirectoryPicker !== "function") return false;
  return !win.matchMedia?.("(pointer: coarse)").matches;
}
