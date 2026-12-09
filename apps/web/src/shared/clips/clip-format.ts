import {
  CLIP_MAX_DURATION_MS,
  CLIP_MAX_FILE_BYTES,
  type Clip,
  type ClipTab,
  type ClipUsage,
} from "@big-brain/types";

/** "0:04" for a clip length. Rounds up so a 3.2 s clip reads 0:04, never 0:00. */
export function formatClipDuration(ms: number): string {
  const total = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, "0")}`;
}

/** "42 MB", "375 KB". Binary units, one decimal under 10. */
export function formatBytes(bytes: number): string {
  const b = Math.max(0, bytes);
  if (b < 1024) return `${b} B`;
  if (b < 1024 * 1024) return `${Math.round(b / 1024)} KB`;
  const mb = b / (1024 * 1024);
  if (mb < 1024) return `${mb < 10 ? Math.round(mb * 10) / 10 : Math.round(mb)} MB`;
  const gb = mb / 1024;
  return `${Math.round(gb * 10) / 10} GB`;
}

/** Whole megabytes for the usage bar: "42 MB of 100 MB". */
function megabytes(bytes: number): string {
  return `${Math.round((bytes / (1024 * 1024)) * 10) / 10} MB`;
}

export interface UsageView {
  used: string;
  limit: string;
  percent: number;
  /** Past 90 percent of the limit. */
  near: boolean;
  full: boolean;
}

/** Usage of the viewer's own 100 MB, ready to show. */
export function mineUsageView(usage: ClipUsage): UsageView {
  const limit = Math.max(1, usage.mineLimitBytes);
  const percent = Math.min(100, Math.round((usage.mineBytes / limit) * 100));
  return { used: megabytes(usage.mineBytes), limit: megabytes(usage.mineLimitBytes), percent, near: percent >= 90, full: usage.mineBytes >= usage.mineLimitBytes };
}

/** Would adding this file go past the person's limit, or the shared one? System clips count toward neither. */
export function wouldExceed(usage: ClipUsage, fileBytes: number, system: boolean): "person" | "total" | null {
  if (system) return null;
  if (usage.mineBytes + fileBytes > usage.mineLimitBytes) return "person";
  if (usage.totalBytes + fileBytes > usage.totalLimitBytes) return "total";
  return null;
}

export const EXCEEDS_MESSAGE = {
  person: "This clip would go over your 100 MB. Delete a clip you no longer need and try again.",
  total: "The shared clip storage is full. Ask a Superadmin to free some space.",
} as const;

export const CLIP_FILE_PROBLEM = "Choose an MP4 clip under 15 MB.";
export const CLIP_LENGTH_PROBLEM = "Clips can be 10 seconds at most. Trim it and try again.";

/** Type and size check before the file is read. Returns the message to show, or undefined when fine. */
export function clipFileProblem(file: { type: string; name: string; size: number }): string | undefined {
  const mp4 = file.type === "video/mp4" || (file.type === "" && /\.mp4$/i.test(file.name));
  if (!mp4 || file.size > CLIP_MAX_FILE_BYTES || file.size <= 0) return CLIP_FILE_PROBLEM;
  return undefined;
}

/** Length check once the browser has read the video. A small allowance covers rounding in the container. */
export function clipLengthProblem(durationMs: number): string | undefined {
  if (!Number.isFinite(durationMs) || durationMs <= 0) return CLIP_FILE_PROBLEM;
  return durationMs > CLIP_MAX_DURATION_MS + 50 ? CLIP_LENGTH_PROBLEM : undefined;
}

export const CLIP_TITLE_MAX = 60;

/** "I will be back.mp4" becomes "I will be back". Clamped to the title limit. */
export function titleFromFileName(name: string): string {
  const base = name.replace(/\.[^.\\/]+$/, "").replace(/[_]+/g, " ").replace(/\s+/g, " ").trim();
  return base.slice(0, CLIP_TITLE_MAX);
}

export function clipTitleProblem(title: string): string | undefined {
  const t = title.trim();
  if (!t) return "Give the clip a title.";
  if (t.length > CLIP_TITLE_MAX) return `Use ${CLIP_TITLE_MAX} characters or fewer.`;
  return undefined;
}

/** The picker's filter, applied here too so the grid is right even before the server answers. */
export function filterClips(clips: readonly Clip[], tab: ClipTab, query: string): Clip[] {
  const q = query.trim().toLowerCase();
  return clips.filter((c) => (tab === "all" || c.mine) && (!q || c.title.toLowerCase().includes(q)));
}

export type ClipSortKey = "title" | "durationMs" | "sizeBytes" | "createdAt" | "visibility";

/** Sorted copy. Titles compare without case; ties keep the newest first. */
export function sortClips(clips: readonly Clip[], key: ClipSortKey, direction: "asc" | "desc"): Clip[] {
  const sign = direction === "asc" ? 1 : -1;
  const value = (c: Clip): string | number => (key === "title" ? c.title.toLowerCase() : key === "createdAt" ? Date.parse(c.createdAt) : c[key]);
  return [...clips].sort((a, b) => {
    const x = value(a);
    const y = value(b);
    const d = x < y ? -1 : x > y ? 1 : 0;
    return d !== 0 ? d * sign : Date.parse(b.createdAt) - Date.parse(a.createdAt);
  });
}

export interface PersonUsage {
  id: string;
  name: string;
  clips: number;
  bytes: number;
}

/** Storage per person for the Superadmin view. System clips are left out: they count toward nobody. */
export function usageByPerson(clips: readonly Clip[]): PersonUsage[] {
  const map = new Map<string, PersonUsage>();
  for (const c of clips) {
    if (c.system || !c.owner) continue;
    const row = map.get(c.owner.id) ?? { id: c.owner.id, name: c.owner.name, clips: 0, bytes: 0 };
    row.clips += 1;
    row.bytes += c.sizeBytes;
    map.set(c.owner.id, row);
  }
  return [...map.values()].sort((a, b) => b.bytes - a.bytes || a.name.localeCompare(b.name));
}

export type OwnerFilter = "all" | "system" | (string & {});

/** The manage view's filter: everyone, system clips only, or one person's, plus the search text. */
export function filterManaged(clips: readonly Clip[], owner: OwnerFilter, query: string): Clip[] {
  const q = query.trim().toLowerCase();
  return clips.filter((c) => {
    if (owner === "system" && !c.system) return false;
    if (owner !== "all" && owner !== "system" && c.owner?.id !== owner) return false;
    return !q || c.title.toLowerCase().includes(q) || (c.owner?.name.toLowerCase().includes(q) ?? false);
  });
}

/** "Deleting 12 of 40..." */
export function deleteProgressLabel(done: number, total: number): string {
  return `Deleting ${Math.min(done, total)} of ${total}...`;
}
