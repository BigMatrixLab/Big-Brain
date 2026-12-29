import type {
  DocumentCategory,
  DocumentTypeId,
  HubCounts,
  HubEntity,
  HubItem,
  HubItemsPage,
  HubItemsQuery,
  PersonRef,
} from "@big-brain/types";
import { DEFAULT_CATEGORY_IDS } from "@big-brain/types";

/*
 * The organised Document Hub (docs/01-product/feature-plan.md, "Document Hub"): default categories,
 * demo organisation files, and the filtering, sorting, paging and counts that the mock and the API
 * share, so both answer the same way. Pure functions; no storage.
 */

/** Superadmins are reminded this many days before, and "Expiring" lists what expires within the first. */
export const EXPIRY_REMINDER_DAYS = [30, 7] as const;
export const EXPIRING_WITHIN_DAYS = 30;
export const HUB_PAGE_SIZE = 30;
/** A member sees a change notice for this long, unless they dismiss it. */
export const CHANGE_NOTICE_DAYS = 30;

export const DEFAULT_CATEGORIES: DocumentCategory[] = [
  { id: DEFAULT_CATEGORY_IDS.hrLetters, name: "HR letters", parentId: null, position: 0, retired: false },
  { id: DEFAULT_CATEGORY_IDS.payroll, name: "Payroll", parentId: null, position: 1, retired: false },
  { id: DEFAULT_CATEGORY_IDS.personal, name: "Personal files", parentId: null, position: 2, retired: false },
  { id: DEFAULT_CATEGORY_IDS.contracts, name: "Contracts & NDAs", parentId: null, position: 3, retired: false },
  { id: DEFAULT_CATEGORY_IDS.mous, name: "MoUs", parentId: null, position: 4, retired: false },
  { id: DEFAULT_CATEGORY_IDS.funding, name: "Funding", parentId: null, position: 5, retired: false },
  { id: DEFAULT_CATEGORY_IDS.invoices, name: "Invoices", parentId: null, position: 6, retired: false },
  { id: DEFAULT_CATEGORY_IDS.finance, name: "Finance", parentId: null, position: 7, retired: false },
  { id: DEFAULT_CATEGORY_IDS.procurement, name: "Procurement", parentId: null, position: 8, retired: false },
  { id: DEFAULT_CATEGORY_IDS.sales, name: "Sales", parentId: null, position: 9, retired: false },
  { id: DEFAULT_CATEGORY_IDS.administration, name: "Administration", parentId: null, position: 10, retired: false },
  { id: DEFAULT_CATEGORY_IDS.other, name: "Other", parentId: null, position: 11, retired: false },
];

const C = DEFAULT_CATEGORY_IDS;

/**
 * Where each issued type files itself until someone moves it: HR letters, Payroll for payslips,
 * Finance for vouchers, receipts and advances, Procurement for requisitions and orders, Sales for
 * quotations and invoices, Administration for office orders and participation certificates.
 */
export const ISSUED_CATEGORY: Record<DocumentTypeId, string> = {
  "offer-letter": C.hrLetters,
  "appointment-letter": C.hrLetters,
  "experience-certificate": C.hrLetters,
  "salary-certificate": C.hrLetters,
  "employment-certificate": C.hrLetters,
  "internship-certificate": C.hrLetters,
  noc: C.hrLetters,
  "release-letter": C.hrLetters,
  "probation-confirmation-letter": C.hrLetters,
  "promotion-letter": C.hrLetters,
  "salary-increment-letter": C.hrLetters,
  "warning-letter": C.hrLetters,
  "termination-letter": C.hrLetters,
  "recommendation-letter": C.hrLetters,
  payslip: C.payroll,
  "payment-voucher": C.finance,
  "money-receipt": C.finance,
  "cash-advance-requisition": C.finance,
  "advance-settlement": C.finance,
  "purchase-requisition": C.procurement,
  "work-order": C.procurement,
  "purchase-order": C.procurement,
  quotation: C.sales,
  invoice: C.sales,
  "office-order": C.administration,
  "certificate-of-participation": C.administration,
};

/** The category an issued document files itself under. Types added later go to HR letters. */
export function defaultIssuedCategory(typeId: DocumentTypeId | string): string {
  return ISSUED_CATEGORY[typeId as DocumentTypeId] ?? C.hrLetters;
}

/** People's own files go to Personal files. */
export const DEFAULT_UPLOAD_CATEGORY = DEFAULT_CATEGORY_IDS.personal;

/** Lower case, single spaces, no duplicates, at most 20. */
export function normalizeTags(tags: readonly string[] | undefined): string[] {
  const out: string[] = [];
  for (const raw of tags ?? []) {
    const tag = raw.trim().replace(/\s+/g, " ").toLowerCase().slice(0, 40);
    if (tag && !out.includes(tag)) out.push(tag);
  }
  return out.slice(0, 20);
}

const DAY_MS = 86_400_000;

/** Whole days from `from` to `to`, both "YYYY-MM-DD". */
export function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY_MS);
}

/** Which reminder is due for something expiring in `daysLeft` days: 7, 30, or none. */
export function expiryReminderFor(daysLeft: number): 7 | 30 | null {
  if (daysLeft < 0) return null;
  if (daysLeft <= 7) return 7;
  if (daysLeft <= 30) return 30;
  return null;
}

export function isExpiring(item: Pick<HubItem, "expiresOn" | "archived">, today: string): boolean {
  if (!item.expiresOn || item.archived) return false;
  const left = daysBetween(today, item.expiresOn);
  return left >= 0 && left <= EXPIRING_WITHIN_DAYS;
}

/** "Contracts & NDAs › Leases" for a sub-category, the name for a top-level one. */
export function categoryPath(categories: readonly DocumentCategory[], id: string): string {
  const cat = categories.find((c) => c.id === id);
  if (!cat) return "Uncategorised";
  const parent = cat.parentId ? categories.find((c) => c.id === cat.parentId) : undefined;
  return parent ? `${parent.name} › ${cat.name}` : cat.name;
}

/** The category and its sub-categories, so choosing "Funding" also lists "Funding › Grants". */
export function categoryAndChildren(categories: readonly DocumentCategory[], id: string): Set<string> {
  return new Set([id, ...categories.filter((c) => c.parentId === id).map((c) => c.id)]);
}

function haystack(item: HubItem): string {
  return [item.title, item.referenceNumber ?? "", item.person?.name ?? "", item.counterparty ?? "", item.file?.fileName ?? "", item.tags.join(" "), item.notes ?? ""]
    .join(" ")
    .toLowerCase();
}

function entityMatches(entity: HubEntity | null, wanted: HubItemsQuery["entity"]): boolean {
  if (!wanted || wanted === "all") return true;
  // Files without an entity (most people's files) belong to everyone's view.
  return entity === null || entity === "both" || entity === wanted;
}

/** Items the viewer may see at all: confidential ones only for Superadmins. */
export function visibleTo(items: readonly HubItem[], superadmin: boolean): HubItem[] {
  return superadmin ? [...items] : items.filter((i) => !i.confidential);
}

/** One query's matches, before sorting. `today` is the Dhaka day. */
export function matchesHubQuery(item: HubItem, query: HubItemsQuery, today: string, categories: readonly DocumentCategory[]): boolean {
  const view = query.view ?? "all";
  if (view === "archived") {
    if (!item.archived) return false;
  } else if (item.archived) return false;
  if (view === "drafts" && !(item.kind === "issued" && item.status === "draft")) return false;
  if (view === "expiring" && !isExpiring(item, today)) return false;
  if (view === "confidential" && !item.confidential) return false;
  if (!entityMatches(item.entity, query.entity)) return false;
  if (query.categoryId && !categoryAndChildren(categories, query.categoryId).has(item.categoryId)) return false;
  if (query.personId && item.person?.id !== query.personId) return false;
  if (query.projectId && item.project?.id !== query.projectId) return false;
  if (query.tag && !item.tags.includes(query.tag.toLowerCase())) return false;
  if (query.kind && item.kind !== query.kind) return false;
  if (query.status && item.status !== query.status) return false;
  const q = query.q?.trim().toLowerCase();
  return !q || haystack(item).includes(q);
}

export function sortHubItems(items: HubItem[], sort: HubItemsQuery["sort"] = "newest"): HubItem[] {
  const byDate = (a: HubItem, b: HubItem) => b.date.localeCompare(a.date) || a.title.localeCompare(b.title);
  if (sort === "oldest") return items.sort((a, b) => -byDate(a, b));
  if (sort === "title") return items.sort((a, b) => a.title.localeCompare(b.title) || byDate(a, b));
  if (sort === "expiry") return items.sort((a, b) => (a.expiresOn ?? "9999").localeCompare(b.expiresOn ?? "9999") || byDate(a, b));
  return items.sort(byDate);
}

/** Filters, sorts and pages. The cursor is the offset of the next page. */
export function pageHubItems(all: readonly HubItem[], query: HubItemsQuery, today: string, categories: readonly DocumentCategory[]): HubItemsPage {
  const matches = sortHubItems(
    all.filter((i) => matchesHubQuery(i, query, today, categories)),
    query.sort,
  );
  const start = Math.max(0, Number(query.cursor ?? 0) || 0);
  const limit = Math.min(100, Math.max(1, query.limit ?? HUB_PAGE_SIZE));
  const items = matches.slice(start, start + limit);
  const next = start + limit < matches.length ? String(start + limit) : null;
  return { items, nextCursor: next, total: matches.length };
}

/** The left rail's counts for this entity filter. */
export function countHubItems(all: readonly HubItem[], entity: HubItemsQuery["entity"], today: string): HubCounts {
  const inScope = all.filter((i) => entityMatches(i.entity, entity));
  const live = inScope.filter((i) => !i.archived);
  const categories: Record<string, number> = {};
  const people = new Map<string, { person: PersonRef; count: number }>();
  const tags = new Map<string, number>();
  for (const item of live) {
    categories[item.categoryId] = (categories[item.categoryId] ?? 0) + 1;
    if (item.person) {
      const row = people.get(item.person.id) ?? { person: item.person, count: 0 };
      row.count += 1;
      people.set(item.person.id, row);
    }
    for (const tag of item.tags) tags.set(tag, (tags.get(tag) ?? 0) + 1);
  }
  return {
    all: live.length,
    drafts: live.filter((i) => i.kind === "issued" && i.status === "draft").length,
    expiring: live.filter((i) => isExpiring(i, today)).length,
    confidential: live.filter((i) => i.confidential).length,
    archived: inScope.length - live.length,
    categories,
    people: [...people.values()].sort((a, b) => a.person.name.localeCompare(b.person.name)),
    tags: [...tags.entries()].map(([tag, count]) => ({ tag, count })).sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag)),
  };
}

// ---------- Demo organisation files (mock and the API's demo data) ----------

export interface LibrarySeed {
  id: string;
  title: string;
  categoryId: string;
  entity: HubEntity;
  counterparty?: string;
  personId?: string;
  projectId?: string;
  opportunityId?: string;
  signedOn?: string;
  expiresOn?: string;
  notes?: string;
  tags: string[];
  confidential?: boolean;
  createdBy: string;
  createdAt: string;
  file: { fileName: string; size: number; mimeType: string };
}

const PDF = "application/pdf";

export const LIBRARY_SEEDS: LibrarySeed[] = [
  {
    id: "lib_01",
    title: "MoU with University of Dhaka, CSE",
    categoryId: DEFAULT_CATEGORY_IDS.mous,
    entity: "lab",
    counterparty: "University of Dhaka, Department of CSE",
    projectId: "prj_bangla_nlp",
    signedOn: "2025-06-10",
    expiresOn: "2027-06-09",
    notes: "Shared lab access and co-supervision of two MSc students a year.",
    tags: ["research", "partnership"],
    createdBy: "usr_monir",
    createdAt: "2025-06-11T05:00:00Z",
    file: { fileName: "mou-du-cse-signed.pdf", size: 1_820_000, mimeType: PDF },
  },
  {
    id: "lib_02",
    title: "NDA, Acme Logistics",
    categoryId: DEFAULT_CATEGORY_IDS.contracts,
    entity: "solutions",
    counterparty: "Acme Logistics Ltd",
    signedOn: "2025-12-20",
    expiresOn: "2026-12-19",
    tags: ["nda", "client"],
    createdBy: "usr_tanvir",
    createdAt: "2025-12-21T06:30:00Z",
    file: { fileName: "nda-acme-logistics.pdf", size: 412_000, mimeType: PDF },
  },
  {
    id: "lib_03",
    title: "Ledger Mobile service agreement",
    categoryId: DEFAULT_CATEGORY_IDS.contracts,
    entity: "solutions",
    counterparty: "City Bank PLC",
    projectId: "prj_ledger",
    signedOn: "2026-02-01",
    expiresOn: "2027-01-31",
    notes: "Fixed fee in three milestones. Support for 12 months after launch.",
    tags: ["client", "agreement"],
    createdBy: "usr_tanvir",
    createdAt: "2026-02-02T04:00:00Z",
    file: { fileName: "city-bank-ledger-sla.pdf", size: 960_000, mimeType: PDF },
  },
  {
    id: "lib_04",
    title: "ICT Division grant award letter",
    categoryId: DEFAULT_CATEGORY_IDS.funding,
    entity: "lab",
    counterparty: "ICT Division",
    projectId: "prj_monsoon",
    opportunityId: "opp_monsoon",
    signedOn: "2025-12-15",
    tags: ["grant", "award"],
    createdBy: "usr_monir",
    createdAt: "2025-12-16T05:00:00Z",
    file: { fileName: "ict-award-letter.pdf", size: 640_000, mimeType: PDF },
  },
  {
    id: "lib_05",
    title: "Climate action fund application",
    categoryId: DEFAULT_CATEGORY_IDS.funding,
    entity: "lab",
    counterparty: "Climate action fund",
    opportunityId: "opp_air",
    tags: ["grant", "application"],
    createdBy: "usr_ayesha",
    createdAt: "2026-11-10T08:00:00Z",
    file: { fileName: "air-quality-application-v3.pdf", size: 2_300_000, mimeType: PDF },
  },
  {
    id: "lib_06",
    title: "Disbursement form, first tranche",
    categoryId: DEFAULT_CATEGORY_IDS.funding,
    entity: "lab",
    counterparty: "ICT Division",
    projectId: "prj_monsoon",
    opportunityId: "opp_monsoon",
    signedOn: "2026-01-10",
    tags: ["disbursement"],
    createdBy: "usr_sadia",
    createdAt: "2026-01-11T04:30:00Z",
    file: { fileName: "disbursement-tranche-1.pdf", size: 380_000, mimeType: PDF },
  },
  {
    id: "lib_07",
    title: "Office lease, Banani",
    categoryId: DEFAULT_CATEGORY_IDS.contracts,
    entity: "both",
    counterparty: "Banani Properties Ltd",
    signedOn: "2024-12-28",
    expiresOn: "2026-12-27",
    notes: "Renewal notice is due 60 days before the end date.",
    tags: ["lease", "office"],
    createdBy: "usr_tanvir",
    createdAt: "2024-12-29T05:00:00Z",
    file: { fileName: "banani-office-lease.pdf", size: 1_150_000, mimeType: PDF },
  },
  {
    id: "lib_08",
    title: "Executive compensation agreement",
    categoryId: DEFAULT_CATEGORY_IDS.contracts,
    entity: "solutions",
    personId: "usr_farhan",
    signedOn: "2026-01-05",
    expiresOn: "2027-01-04",
    tags: ["compensation"],
    confidential: true,
    createdBy: "usr_tanvir",
    createdAt: "2026-01-05T09:00:00Z",
    file: { fileName: "exec-compensation-farhan.pdf", size: 290_000, mimeType: PDF },
  },
  {
    id: "lib_09",
    title: "Invoice INV-2026-031, City Bank",
    categoryId: DEFAULT_CATEGORY_IDS.invoices,
    entity: "solutions",
    counterparty: "City Bank PLC",
    projectId: "prj_ledger",
    signedOn: "2026-11-05",
    tags: ["invoice", "client"],
    createdBy: "usr_sadia",
    createdAt: "2026-11-05T07:00:00Z",
    file: { fileName: "inv-2026-031.pdf", size: 120_000, mimeType: PDF },
  },
];

/** Names of the projects and funding calls the demo files link to. */
export const LINK_NAMES: Record<string, string> = {
  prj_scriptor: "Scriptor",
  prj_ledger: "Ledger Mobile",
  prj_monsoon: "Monsoon Sensors",
  prj_bangla_nlp: "Bangla NLP Corpus",
  opp_monsoon: "Lab research grant 2026",
  opp_air: "Air quality sensor network",
  opp_ugc2027: "University research grant 2027",
};

// ---------- Storage meter and export (Superadmin) ----------

export const STORAGE_LIMIT_BYTES = 10 * 1024 ** 3;
export const STORAGE_WARN_BYTES = 8 * 1024 ** 3;

/** Plain names for the modules that own stored files. */
export const MODULE_LABEL: Record<string, string> = {
  avatar: "Profile photos",
  card: "Card attachments",
  chat: "Chat",
  expense: "Expense receipts",
  fund: "Fund documents",
  fund_call: "Funding calls",
  document: "Issued letters",
  leave: "Leave attachments",
  person_file: "People's files",
  library_file: "Organisation files",
  note: "Pictures in notes",
};

export function moduleLabel(module: string): string {
  return MODULE_LABEL[module] ?? module.replace(/_/g, " ");
}

/** A file or folder name that every system accepts: no slashes or reserved characters, at most 120 characters. */
export function safeName(name: string): string {
  const cleaned = name.replace(/[\\/:*?"<>|\u0000-\u001f]+/g, " ").replace(/\s+/g, " ").trim().replace(/^\.+/, "");
  return (cleaned || "Untitled").slice(0, 120);
}

/** "Lab/Funding/ICT Division grant award letter.pdf": entity, then category or module, then the title with the file's extension. */
export function exportPath(parts: { entity?: string | null; folder: string; subfolder?: string | null; title: string; fileName: string; version?: number }): string {
  const ext = /\.[A-Za-z0-9]{1,8}$/.exec(parts.fileName)?.[0] ?? "";
  const base = safeName(parts.title.replace(/\.[A-Za-z0-9]{1,8}$/, ""));
  const file = `${base}${parts.version && parts.version > 1 ? ` (v${parts.version})` : ""}${ext.toLowerCase()}`;
  return [parts.entity ? safeName(parts.entity) : "Shared", safeName(parts.folder), parts.subfolder ? safeName(parts.subfolder) : null, file].filter(Boolean).join("/");
}

const ENTITY_NAME: Record<string, string> = { solutions: "Company", lab: "Lab", both: "Company and Lab" };
export function entityName(entity: string | null | undefined): string | null {
  return entity ? (ENTITY_NAME[entity] ?? entity) : null;
}

/** The file list as CSV, one row per stored file, with a header row. */
export function storedFilesCsv(files: ReadonlyArray<Record<string, unknown>>, columns: readonly string[]): string {
  const cell = (v: unknown) => {
    const s = v === null || v === undefined ? "" : String(v);
    return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return [columns.join(","), ...files.map((f) => columns.map((c) => cell(f[c])).join(","))].join("\r\n");
}
