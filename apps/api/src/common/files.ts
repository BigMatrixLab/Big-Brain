import { schema, type Db } from "@big-brain/db";
import { eq } from "drizzle-orm";
import type { Context } from "hono";
import type { AppEnv, Env } from "../env";
import { hmacSign, hmacVerify } from "../lib/crypto";
import { newId } from "../lib/ids";
import { isAdmin } from "./permissions";
import type { Viewer } from "./session";
import { apiOrigin } from "./people";
import { invalid } from "./errors";

/*
 * Files are private (docs/09-security). The browser gets short-lived signed URLs
 * that point at this Worker, which streams to and from R2. No R2 S3 keys and no
 * public buckets. Each owning module registers who may read its files.
 */

export type FileRow = typeof schema.files.$inferSelect;
export type FileAccessCheck = (c: Context<AppEnv>, viewer: Viewer, file: FileRow) => Promise<boolean>;

const accessChecks = new Map<string, FileAccessCheck>();

/** Called once at import time by each module that owns files ("card", "chat", "expense" ...). */
export function registerFileAccess(ownerModule: string, check: FileAccessCheck): void {
  accessChecks.set(ownerModule, check);
}

/** Uploader and Admins by default; a module's registered check otherwise. */
export async function canReadFile(c: Context<AppEnv>, viewer: Viewer, file: FileRow): Promise<boolean> {
  if (file.uploadedBy === viewer.id) return true;
  const check = accessChecks.get(file.ownerModule);
  if (check) return check(c, viewer, file);
  return isAdmin(viewer);
}

/** Size limits per module, in bytes. */
export const FILE_LIMITS: Record<string, number> = {
  avatar: 2 * 1024 * 1024,
  signature: 1024 * 1024,
  card: 25 * 1024 * 1024,
  chat: 25 * 1024 * 1024,
  expense: 10 * 1024 * 1024,
  fund: 25 * 1024 * 1024,
  fund_call: 25 * 1024 * 1024,
  document: 10 * 1024 * 1024,
  leave: 10 * 1024 * 1024,
  person_file: 10 * 1024 * 1024,
  library_file: 25 * 1024 * 1024,
};

const UPLOAD_TTL_MS = 10 * 60 * 1000;
const DOWNLOAD_TTL_MS = 5 * 60 * 1000;

async function signedUrl(c: Context<AppEnv>, verb: "put" | "get", fileId: string, ttlMs: number, download = false): Promise<{ url: string; expiresAt: string }> {
  const exp = Date.now() + ttlMs;
  const sig = await hmacSign(c.env.AUTH_SECRET, `${verb}:${fileId}:${exp}`);
  const save = download ? "&download=1" : "";
  return { url: `${apiOrigin(c)}/api/v1/files/${encodeURIComponent(fileId)}/blob?exp=${exp}&sig=${sig}${save}`, expiresAt: new Date(exp).toISOString() };
}

/** `?download=1` (or `true`) on a URL endpoint: the browser should save the file instead of showing it. */
export function wantsDownload(c: Context<AppEnv>): boolean {
  const value = c.req.query("download");
  return value === "1" || value === "true";
}

/**
 * The Content-Disposition header for a stored file. `attachment` makes the browser save it under
 * its own name; `inline` shows it. The plain `filename` is an ASCII fallback, `filename*` carries
 * the real name (Bangla and other non-ASCII names included, RFC 6266 and RFC 5987).
 */
export function contentDisposition(kind: "inline" | "attachment", fileName: string): string {
  const name = fileName.replace(/[\r\n]/g, " ").trim() || "file";
  const ascii = name.replace(/[^\x20-\x7e]/g, "_").replace(/["\\]/g, "_");
  const encoded = encodeURIComponent(name).replace(/['()*]/g, (ch) => `%${ch.charCodeAt(0).toString(16).toUpperCase()}`);
  return `${kind}; filename="${ascii}"; filename*=UTF-8''${encoded}`;
}

export async function verifyBlobSignature(env: Env, verb: "put" | "get", fileId: string, exp: string | undefined, sig: string | undefined): Promise<boolean> {
  if (!exp || !sig || Number(exp) < Date.now()) return false;
  return hmacVerify(env.AUTH_SECRET, `${verb}:${fileId}:${exp}`, sig);
}

export interface UploadRequest {
  fileName: string;
  contentType: string;
  size: number;
  ownerModule: string;
}

/**
 * Records a pending file and returns a signed upload URL (PUT the bytes to it).
 * Modules call this from their own upload-url routes, or the browser uses /v1/files/upload-url.
 */
export async function createUpload(c: Context<AppEnv>, viewer: Viewer, input: UploadRequest): Promise<{ fileId: string; uploadUrl: string; expiresAt: string }> {
  const limit = FILE_LIMITS[input.ownerModule] ?? 10 * 1024 * 1024;
  if (input.size <= 0) invalid("The file is empty.", { size: "Choose a file with content." });
  if (input.size > limit) invalid(`Files here can be up to ${Math.round(limit / 1024 / 1024)} MB.`, { size: `Choose a file up to ${Math.round(limit / 1024 / 1024)} MB.` });
  const db: Db = c.var.db;
  const now = Date.now();
  const fileId = newId("fil", now);
  await db.insert(schema.files).values({
    id: fileId,
    r2Key: `${input.ownerModule}/${fileId}`,
    filename: input.fileName.slice(0, 200),
    contentType: input.contentType || "application/octet-stream",
    sizeBytes: input.size,
    ownerModule: input.ownerModule,
    uploadedBy: viewer.id,
    createdAt: now,
  });
  const { url, expiresAt } = await signedUrl(c, "put", fileId, UPLOAD_TTL_MS);
  return { fileId, uploadUrl: url, expiresAt };
}

/**
 * A short-lived download URL, after the access check. Every URL endpoint that calls this accepts
 * `?download=1`, which makes the link answer with `Content-Disposition: attachment` so the browser
 * saves the file under its name (the link is on the API's origin, where `<a download>` is ignored).
 */
export async function downloadUrl(c: Context<AppEnv>, fileId: string, options: { download?: boolean } = {}): Promise<{ url: string; expiresAt: string }> {
  return signedUrl(c, "get", fileId, DOWNLOAD_TTL_MS, options.download ?? wantsDownload(c));
}

export async function getFile(db: Db, fileId: string): Promise<FileRow | undefined> {
  return db.select().from(schema.files).where(eq(schema.files.id, fileId)).get();
}
