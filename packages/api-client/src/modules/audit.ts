import type { AuditAction, AuditEntry, AuditQuery, AuditTarget, Page, PersonRef } from "@big-brain/types";
import { dhakaDayKey, formatDateTime } from "@big-brain/shared";
import type { Http } from "../http";
import { qs } from "../http";
import { hoursFromNow, personRef } from "../mock/fixtures";
import { invalid, mockList, mockRead, newId, nowIso, requireLevel, viewer } from "../mock/transport";

export interface AuditApi {
  /** The audit log, newest first, one page at a time. Superadmin only. */
  list(query?: AuditQuery): Promise<Page<AuditEntry>>;
  /** Every entry matching the filters as CSV text (no paging). Superadmin only; the export itself is audited. */
  export(query?: Omit<AuditQuery, "cursor" | "limit">): Promise<string>;
}

// ---------- Mock store ----------

/** What a module mock passes to `recordAudit`. Time, IP and device are filled in. */
export interface AuditRecordInput {
  actor: PersonRef;
  action: AuditAction;
  target: AuditTarget;
  details: string;
  ip?: string;
  device?: string;
}

const DEFAULT_PAGE = 25;

/** Seed entries over the last month, relative to FIXTURE_NOW. */
export function seed(): AuditEntry[] {
  const tanvir = personRef("usr_tanvir");
  const monir = personRef("usr_monir");
  const person = (id: string): AuditTarget => {
    const p = personRef(id);
    return { type: "person", id: p.id, label: p.name };
  };
  const office = { ip: "103.48.16.21", device: "Chrome on Windows" };
  const phone = { ip: "37.111.204.9", device: "Safari on iPhone" };
  const mac = { ip: "103.48.16.34", device: "Safari on Mac" };

  const rows: Array<Omit<AuditEntry, "id">> = [
    { at: hoursFromNow(-1.4), actor: tanvir, action: "finance.record_viewed", target: { type: "fund", id: "fund_lab_general", label: "Lab general fund" }, details: "Opened the fund sheet", ...office },
    { at: hoursFromNow(-2.2), actor: tanvir, action: "finance.expense_decided", target: { type: "expense", id: "exp_198", label: "Expense request EXP-198" }, details: "Approved", ...office },
    { at: hoursFromNow(-19), actor: monir, action: "document.issued", target: { type: "document", id: "doc_sol_118", label: "Experience letter SOL-2026-118" }, details: "Issued to Imran Hossain", ...mac },
    { at: hoursFromNow(-26), actor: tanvir, action: "person.invited", target: person("usr_ruma"), details: "Research Assistant, Member, Lab", ...office },
    { at: hoursFromNow(-30), actor: tanvir, action: "person.password_reset", target: person("usr_imran"), details: "Temporary password emailed", ...office },
    { at: hoursFromNow(-44), actor: tanvir, action: "finance.transaction_created", target: { type: "fund", id: "fund_sol_ops", label: "Company operations fund" }, details: "Expense added under Software", ...office },
    { at: hoursFromNow(-50), actor: monir, action: "document.viewed", target: { type: "document", id: "doc_lab_052", label: "Salary certificate LAB-2026-052" }, details: "Viewed Nadia Karim's document", ...mac },
    { at: hoursFromNow(-70), actor: tanvir, action: "session.revoked", target: person("usr_karim"), details: "Signed out Chrome on Android", ...phone },
    { at: hoursFromNow(-96), actor: tanvir, action: "person.level_changed", target: person("usr_rafi"), details: "Member to Admin", ...office },
    { at: hoursFromNow(-96.2), actor: tanvir, action: "person.role_changed", target: person("usr_rafi"), details: "Researcher to Project Manager", ...office },
    { at: hoursFromNow(-120), actor: tanvir, action: "finance.month_closed", target: { type: "month", id: "month_2026_10", label: "October 2026" }, details: "Closed for both entities", ...office },
    { at: hoursFromNow(-122), actor: monir, action: "chat.exported", target: { type: "conversation", id: "dm_audit_1", label: "Direct messages, two people" }, details: "Exported for an HR review", ...mac },
    { at: hoursFromNow(-145), actor: tanvir, action: "role.updated", target: { type: "role", id: "role_designer", label: "Designer" }, details: "Colour changed", ...office },
    { at: hoursFromNow(-170), actor: tanvir, action: "person.deactivated", target: person("usr_jamal"), details: "All sessions ended", ...office },
    { at: hoursFromNow(-190), actor: tanvir, action: "finance.transaction_edited", target: { type: "fund", id: "fund_lab_general", label: "Lab general fund" }, details: "Budget head changed on one expense", ...office },
    { at: hoursFromNow(-216), actor: monir, action: "person.two_factor_reset", target: person("usr_tahmina"), details: "Lost phone and recovery codes", ...mac },
    { at: hoursFromNow(-240), actor: tanvir, action: "trash.restored", target: { type: "trash", id: "card_scr_31", label: "Card SCR-31" }, details: "Restored from Trash", ...office },
    { at: hoursFromNow(-262), actor: tanvir, action: "finance.expense_decided", target: { type: "expense", id: "exp_181", label: "Expense request EXP-181" }, details: "Rejected", ...phone },
    { at: hoursFromNow(-290), actor: monir, action: "document.revised", target: { type: "document", id: "doc_sol_101", label: "Offer letter SOL-2026-101" }, details: "Revision 2", ...mac },
    { at: hoursFromNow(-310), actor: tanvir, action: "role.created", target: { type: "role", id: "role_designer", label: "Designer" }, details: "Default level Member", ...office },
    { at: hoursFromNow(-330), actor: tanvir, action: "person.invited", target: person("usr_karim"), details: "Designer, Member, Company", ...office },
    { at: hoursFromNow(-360), actor: tanvir, action: "finance.record_viewed", target: { type: "fund", id: "fund_sol_ops", label: "Company operations fund" }, details: "Downloaded the fund sheet", ...office },
    { at: hoursFromNow(-400), actor: tanvir, action: "person.entities_changed", target: person("usr_rafi"), details: "Company to Company and Lab", ...office },
    { at: hoursFromNow(-430), actor: monir, action: "finance.month_reopened", target: { type: "month", id: "month_2026_09", label: "September 2026" }, details: "Late invoice for Lab", ...mac },
    { at: hoursFromNow(-436), actor: monir, action: "finance.month_closed", target: { type: "month", id: "month_2026_09", label: "September 2026" }, details: "Closed again after the fix", ...mac },
    { at: hoursFromNow(-480), actor: tanvir, action: "session.revoked_all", target: person("usr_jamal"), details: "Signed out of 2 sessions", ...office },
    { at: hoursFromNow(-520), actor: tanvir, action: "person.invite_resent", target: person("usr_imran"), details: "Invite email sent again", ...office },
    { at: hoursFromNow(-560), actor: tanvir, action: "document.issued", target: { type: "document", id: "doc_lab_050", label: "NOC LAB-2026-050" }, details: "Issued to Ayesha Rahman", ...office },
    { at: hoursFromNow(-600), actor: monir, action: "person.level_changed", target: person("usr_farhan"), details: "Member to Admin", ...mac },
    { at: hoursFromNow(-640), actor: tanvir, action: "finance.expense_decided", target: { type: "expense", id: "exp_176", label: "Expense request EXP-176" }, details: "Marked paid", ...office },
    { at: hoursFromNow(-690), actor: tanvir, action: "person.invited", target: person("usr_imran"), details: "Software Developer, Member, Company", ...office },
  ];
  return rows.map((row, i) => ({ id: `aud_seed_${String(i).padStart(3, "0")}`, ...row }));
}

let store: AuditEntry[] = seed();

/** Called by module mocks after a sensitive action, so the Audit page shows it. */
export function recordAudit(input: AuditRecordInput): AuditEntry {
  const entry: AuditEntry = {
    id: newId("aud"),
    at: nowIso(),
    ip: input.ip ?? "103.48.16.21",
    device: input.device ?? "Chrome on Windows",
    actor: input.actor,
    action: input.action,
    target: input.target,
    details: input.details,
  };
  store = [entry, ...store];
  return entry;
}

/** For tests: back to the seed entries. */
export function resetAuditMock(): void {
  store = seed();
}

const DAY = /^\d{4}-\d{2}-\d{2}$/;

/** Entries matching the filters, newest first. Exported for tests. */
export function filterAudit(entries: readonly AuditEntry[], query: AuditQuery = {}): AuditEntry[] {
  if (query.from && !DAY.test(query.from)) invalid("Enter the start date as a day, such as 2026-11-01.");
  if (query.to && !DAY.test(query.to)) invalid("Enter the end date as a day, such as 2026-11-18.");
  if (query.from && query.to && query.from > query.to) invalid("The start date is after the end date. Swap them and try again.");
  const q = query.q?.trim().toLowerCase();
  return entries
    .filter((e) => !query.actorId || e.actor.id === query.actorId)
    .filter((e) => !query.action || e.action === query.action)
    .filter((e) => !query.personId || e.actor.id === query.personId || (e.target.type === "person" && e.target.id === query.personId))
    .filter((e) => !query.from || dhakaDayKey(e.at) >= query.from)
    .filter((e) => !query.to || dhakaDayKey(e.at) <= query.to)
    .filter((e) => !q || [e.actor.name, e.target.label, e.details, e.action, e.ip, e.device].some((v) => v.toLowerCase().includes(q)))
    .sort((a, b) => b.at.localeCompare(a.at));
}

function pageOf(entries: AuditEntry[], query: AuditQuery): Page<AuditEntry> {
  const limit = Math.min(Math.max(query.limit ?? DEFAULT_PAGE, 1), 100);
  const start = query.cursor ? Number(query.cursor.replace(/^c_/, "")) : 0;
  if (!Number.isInteger(start) || start < 0) invalid("That page link is no longer valid. Reload the audit log.");
  const items = entries.slice(start, start + limit);
  const next = start + limit < entries.length ? `c_${start + limit}` : null;
  return { items, nextCursor: next, total: entries.length };
}

function csvCell(value: string): string {
  return /[",\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value;
}

/** CSV with a header row. Each time carries its zone ("10:30 AM BST"). Exported for tests. */
export function auditToCsv(entries: readonly AuditEntry[]): string {
  const header = ["Time", "Actor", "Action", "Target", "Details", "IP", "Device"];
  const lines = entries.map((e) =>
    [formatDateTime(e.at), e.actor.name, e.action, e.target.label, e.details, e.ip, e.device].map(csvCell).join(","),
  );
  return [header.join(","), ...lines].join("\n");
}

const emptyPage = (): Page<AuditEntry> => ({ items: [], nextCursor: null, total: 0 });

export function mockAuditApi(): AuditApi {
  return {
    list: (query = {}) =>
      mockList(
        () => {
          requireLevel("superadmin", "Only Superadmins can read the audit log.");
          return pageOf(filterAudit(store, query), query);
        },
        () => {
          requireLevel("superadmin", "Only Superadmins can read the audit log.");
          return emptyPage();
        },
      ),
    export: (query = {}) =>
      mockRead(() => {
        requireLevel("superadmin", "Only Superadmins can export the audit log.");
        const rows = filterAudit(store, query);
        const csv = auditToCsv(rows);
        const viewerRef = currentViewerRef();
        recordAudit({
          actor: viewerRef,
          action: "audit.exported",
          target: { type: "audit", id: "audit_log", label: "Audit log" },
          details: `${rows.length} ${rows.length === 1 ? "entry" : "entries"} exported as CSV`,
        });
        return csv;
      }),
  };
}

function currentViewerRef(): PersonRef {
  const v = viewer();
  return { id: v.id, name: v.name, role: v.role, avatarUrl: v.avatarUrl };
}

export function httpAuditApi(http: Http): AuditApi {
  return {
    list: (query = {}) => http.get(`/v1/audit-log${qs({ ...query })}`),
    export: async (query = {}) => {
      const body = await http.get<{ csv: string }>(`/v1/audit-log/export${qs({ ...query })}`);
      return body.csv;
    },
  };
}
