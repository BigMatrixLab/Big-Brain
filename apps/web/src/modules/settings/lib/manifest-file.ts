import type { FileManifestRow } from "@big-brain/types";
import { dhakaDayKey } from "@big-brain/shared";

export const MANIFEST_COLUMNS = ["id", "filename", "contentType", "sizeBytes", "sha256", "module", "bucket", "r2Key", "createdAt", "uploadedBy", "entity", "project", "path"] as const satisfies readonly (keyof FileManifestRow)[];

/**
 * One CSV cell, RFC 4180 style: quoted when it holds a comma, quote or line break, with quotes doubled.
 * A text cell that starts with = + - @ (or a tab or return) gets a leading apostrophe so a spreadsheet
 * never runs it as a formula; file names come from uploads.
 */
export function csvCell(value: string | number | null): string {
  if (value === null) return "";
  let text = String(value);
  if (typeof value === "string" && /^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

/** UTF-8 with a byte order mark, so Excel reads Bangla names correctly. Lines end with CRLF. */
export function manifestToCsv(rows: readonly FileManifestRow[]): string {
  const lines = [MANIFEST_COLUMNS.join(","), ...rows.map((row) => MANIFEST_COLUMNS.map((column) => csvCell(row[column])).join(","))];
  return `﻿${lines.join("\r\n")}\r\n`;
}

export function manifestToJson(rows: readonly FileManifestRow[]): string {
  return `${JSON.stringify(rows, null, 2)}\n`;
}

/** "big-brain-files-2026-12-05.csv", dated in Dhaka. */
export function manifestFileName(kind: "csv" | "json", now: Date | string | number = new Date()): string {
  return `big-brain-files-${dhakaDayKey(now)}.${kind}`;
}
