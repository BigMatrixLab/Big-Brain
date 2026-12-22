import { schema, type Db } from "@big-brain/db";
import type { AuditAction, AuditEntry, AuditQuery, AuditTargetType, Page } from "@big-brain/types";
import { formatDateTime } from "@big-brain/shared";
import { and, desc, eq, gte, lt, or, sql, type SQL } from "drizzle-orm";
import { DELETED_ROLE, loadPersonRefs, refOrPlaceholder } from "../../common/people";

// Reads for the audit log: filters, paging, CSV. The log is append-only; nothing here writes.

export type AuditFilters = Omit<AuditQuery, "cursor" | "limit">;
type AuditRow = typeof schema.auditLog.$inferSelect;

const DEFAULT_PAGE = 25;
/** Most rows one CSV export returns. Keeps the response inside Worker memory and time limits. */
export const EXPORT_MAX_ROWS = 5000;

/** Dhaka is UTC+6 all year, so a Dhaka day starts at 00:00+06:00. */
function dhakaDayStart(day: string): number {
  return Date.parse(`${day}T00:00:00+06:00`);
}

function likeContains(q: string): string {
  return `%${q.toLowerCase().replace(/[\\%_]/g, (m) => `\\${m}`)}%`;
}

function conditions(filters: AuditFilters): SQL[] {
  const t = schema.auditLog;
  const where: SQL[] = [];
  if (filters.actorId) where.push(eq(t.actorId, filters.actorId));
  if (filters.action) where.push(eq(t.action, filters.action));
  if (filters.personId) {
    const match = or(eq(t.actorId, filters.personId), and(eq(t.targetType, "person"), eq(t.targetId, filters.personId)));
    if (match) where.push(match);
  }
  if (filters.from) where.push(gte(t.createdAt, dhakaDayStart(filters.from)));
  // "to" is inclusive: everything before the start of the next Dhaka day.
  if (filters.to) where.push(lt(t.createdAt, dhakaDayStart(filters.to) + 86_400_000));
  const q = filters.q?.trim();
  if (q) {
    const p = likeContains(q);
    const like = (col: unknown) => sql`lower(${col}) like ${p} escape '\\'`;
    const match = or(
      like(t.targetLabel),
      like(t.details),
      like(t.action),
      like(sql`coalesce(${t.ipAddress}, '')`),
      like(sql`coalesce(${t.userAgent}, '')`),
      sql`${t.actorId} in (select id from user where lower(name) like ${p} escape '\\')`,
    );
    if (match) where.push(match);
  }
  return where;
}

/** "Mozilla/5.0 (Windows NT 10.0) ... Chrome/120" -> "Chrome on Windows". Anything else is shown as stored. */
export function deviceFromUserAgent(ua: string | null): string {
  if (!ua) return "Unknown device";
  if (!/mozilla\//i.test(ua)) return ua;
  const os = /iPhone/i.test(ua)
    ? "iPhone"
    : /iPad/i.test(ua)
      ? "iPad"
      : /Android/i.test(ua)
        ? "Android"
        : /Windows/i.test(ua)
          ? "Windows"
          : /Mac OS X|Macintosh/i.test(ua)
            ? "Mac"
            : /Linux/i.test(ua)
              ? "Linux"
              : "";
  const browser = /Edg\//i.test(ua)
    ? "Edge"
    : /Firefox\//i.test(ua)
      ? "Firefox"
      : /Chrome\/|CriOS\//i.test(ua)
        ? "Chrome"
        : /Safari\//i.test(ua)
          ? "Safari"
          : "Browser";
  return os ? `${browser} on ${os}` : browser;
}

async function toEntries(db: Db, origin: string, rows: AuditRow[]): Promise<AuditEntry[]> {
  const refs = await loadPersonRefs(db, origin, [...rows.map((r) => r.actorId), ...rows.filter((r) => r.targetType === "person").map((r) => r.targetId)]);
  // The log is append-only, so a deleted person's name stays in older lines; it is not shown.
  const labelOf = (r: AuditRow) => (r.targetType === "person" && refs.get(r.targetId)?.role.id === DELETED_ROLE.id ? (refs.get(r.targetId)?.name ?? r.targetLabel) : r.targetLabel);
  return rows.map((r) => ({
    id: r.id,
    at: new Date(r.createdAt).toISOString(),
    actor: refOrPlaceholder(refs, r.actorId),
    action: r.action as AuditAction,
    target: { type: r.targetType as AuditTargetType, id: r.targetId, label: labelOf(r) },
    details: r.details,
    ip: r.ipAddress ?? "Unknown",
    device: deviceFromUserAgent(r.userAgent),
  }));
}

function decodeCursor(cursor: string | undefined): { at: number; id: string } | null {
  if (!cursor) return null;
  const m = cursor.match(/^c_(\d+)_(.+)$/);
  return m ? { at: Number(m[1]), id: m[2] as string } : null;
}

/** One page, newest first. Cursor paging on (created_at, id), so new entries never shift a page. 3 queries. */
export async function listAudit(db: Db, origin: string, query: AuditQuery): Promise<Page<AuditEntry>> {
  const t = schema.auditLog;
  const limit = Math.min(Math.max(query.limit ?? DEFAULT_PAGE, 1), 100);
  const where = conditions(query);
  const cursor = decodeCursor(query.cursor);
  if (query.cursor && !cursor) return { items: [], nextCursor: null, total: 0 };
  const pageWhere = [...where];
  if (cursor) {
    const after = or(lt(t.createdAt, cursor.at), and(eq(t.createdAt, cursor.at), lt(t.id, cursor.id)));
    if (after) pageWhere.push(after);
  }
  const [rows, count] = await Promise.all([
    db
      .select()
      .from(t)
      .where(and(...pageWhere))
      .orderBy(desc(t.createdAt), desc(t.id))
      .limit(limit + 1)
      .all(),
    db
      .select({ n: sql<number>`count(*)` })
      .from(t)
      .where(and(...where))
      .get(),
  ]);
  const more = rows.length > limit;
  const pageRows = rows.slice(0, limit);
  const last = pageRows[pageRows.length - 1];
  return {
    items: await toEntries(db, origin, pageRows),
    nextCursor: more && last ? `c_${last.createdAt}_${last.id}` : null,
    total: count?.n ?? 0,
  };
}

/** Every matching entry, up to EXPORT_MAX_ROWS, newest first. */
export async function exportAudit(db: Db, origin: string, filters: AuditFilters): Promise<AuditEntry[]> {
  const t = schema.auditLog;
  const rows = await db
    .select()
    .from(t)
    .where(and(...conditions(filters)))
    .orderBy(desc(t.createdAt), desc(t.id))
    .limit(EXPORT_MAX_ROWS)
    .all();
  return toEntries(db, origin, rows);
}

function csvCell(value: string): string {
  // A leading = + - @ would run as a formula in a spreadsheet; the apostrophe keeps it text.
  const safe = /^[=+\-@]/.test(value) ? `'${value}` : value;
  return /[",\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

/** CSV with a header row. Times are in Dhaka, each with its zone ("10:30 AM BST"). */
export function auditToCsv(entries: readonly AuditEntry[]): string {
  const header = ["Time", "Actor", "Action", "Target", "Details", "IP", "Device"];
  const lines = entries.map((e) => [formatDateTime(e.at), e.actor.name, e.action, e.target.label, e.details, e.ip, e.device].map(csvCell).join(","));
  return [header.join(","), ...lines].join("\n");
}

export { historyForPerson as auditHistoryForPerson } from "./timeline";
