import type { EntityId, LibraryCategory, LibraryHistoryEntry, LibraryVersion, PersonRef } from "@big-brain/types";
import { addDayKeys, dhakaDayKey } from "@big-brain/shared";
import { rememberBlob } from "../mock/blobs";
import { FIXTURE_NOW, personRef } from "../mock/fixtures";

/** The mock's "today" (Dhaka day). */
export const LIBRARY_TODAY = dhakaDayKey(FIXTURE_NOW);

/** A stored library document, as the mock keeps it. Versions and history are newest first. */
export interface LibraryRow {
  id: string;
  title: string;
  categoryId: string;
  entityScope: EntityId | null;
  counterparty: string | null;
  projectId: string | null;
  opportunityId: string | null;
  signedOn: string | null;
  expiresOn: string | null;
  tags: string[];
  notes: string | null;
  confidential: boolean;
  versions: LibraryVersion[];
  history: LibraryHistoryEntry[];
  createdBy: PersonRef;
  createdAt: string;
  updatedAt: string;
  archivedAt: string | null;
  archivedBy: PersonRef | null;
}

const CATEGORY_NAMES: [id: string, name: string][] = [
  ["lcat_mou", "MoU"],
  ["lcat_nda", "NDA"],
  ["lcat_contract", "Contract"],
  ["lcat_funding_application", "Funding application"],
  ["lcat_funding_document", "Funding document"],
  ["lcat_disbursement_form", "Disbursement form"],
  ["lcat_invoice", "Invoice"],
  ["lcat_other", "Other"],
];

export function createLibraryCategories(): LibraryCategory[] {
  return CATEGORY_NAMES.map(([id, name], position) => ({ id, name, position, retired: false }));
}

/** A tiny valid one-page PDF that shows `label`. */
export function fakePdf(label: string): Blob {
  const text = label.replace(/[()\\]/g, "");
  const stream = `BT /F1 18 Tf 72 720 Td (${text}) Tj ET`;
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>",
    `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`,
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
  ];
  let out = "%PDF-1.4\n";
  const offsets: number[] = [];
  objects.forEach((body, i) => {
    offsets.push(out.length);
    out += `${i + 1} 0 obj\n${body}\nendobj\n`;
  });
  const xref = out.length;
  out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (const o of offsets) out += `${String(o).padStart(10, "0")} 00000 n \n`;
  out += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return new Blob([out], { type: "application/pdf" });
}

const PNG_BASE64 = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";

/** A 1 pixel PNG. */
export function fakePng(): Blob {
  const bytes = Uint8Array.from(atob(PNG_BASE64), (c) => c.charCodeAt(0));
  return new Blob([bytes], { type: "image/png" });
}

interface Seed {
  id: string;
  title: string;
  categoryId: string;
  entityScope: EntityId | null;
  counterparty: string | null;
  projectId?: string | null;
  opportunityId?: string | null;
  signedDaysAgo: number | null;
  /** Days from today; negative is already expired. */
  expiresIn: number | null;
  tags: string[];
  notes: string | null;
  confidential?: boolean;
  /** Each entry is one version: file name, kind and note. */
  files: { name: string; kind: "pdf" | "png"; note: string | null }[];
  /** Days since the last change. */
  updatedDaysAgo: number;
  by: string;
}

const SEEDS: Seed[] = [
  {
    id: "lib_mou_buet",
    title: "MoU with BUET CSE Department",
    categoryId: "lcat_mou",
    entityScope: "lab",
    counterparty: "BUET, Department of CSE",
    signedDaysAgo: 120,
    expiresIn: 610,
    tags: ["university", "research"],
    notes: "Joint work on Bangla speech data. Three year term, renewable by mutual consent.",
    files: [
      { name: "buet-cse-mou-draft.pdf", kind: "pdf", note: "Draft sent for review" },
      { name: "buet-cse-mou-signed.pdf", kind: "pdf", note: "Signed copy" },
    ],
    updatedDaysAgo: 40,
    by: "usr_tanvir",
  },
  {
    id: "lib_nda_pathao",
    title: "NDA with Pathao Ltd",
    categoryId: "lcat_nda",
    entityScope: "solutions",
    counterparty: "Pathao Ltd",
    signedDaysAgo: 353,
    expiresIn: 12,
    tags: ["client", "mutual"],
    notes: "Covers the delivery API integration. Renew before the term ends.",
    files: [{ name: "pathao-nda-2025.pdf", kind: "pdf", note: null }],
    updatedDaysAgo: 3,
    by: "usr_farhan",
  },
  {
    id: "lib_contract_scriptor",
    title: "Scriptor development agreement",
    categoryId: "lcat_contract",
    entityScope: "solutions",
    counterparty: "Rupantor Publications Ltd",
    projectId: "prj_scriptor",
    signedDaysAgo: 90,
    expiresIn: 275,
    tags: ["client", "scriptor"],
    notes: "Fixed price build with a three month support period.",
    files: [
      { name: "scriptor-agreement-v1.pdf", kind: "pdf", note: "First signed version" },
      { name: "scriptor-agreement-amendment-1.pdf", kind: "pdf", note: "Amendment 1: added the reviewer role" },
    ],
    updatedDaysAgo: 10,
    by: "usr_farhan",
  },
  {
    id: "lib_fundapp_asr",
    title: "Application: Speech data for Bangla ASR",
    categoryId: "lcat_funding_application",
    entityScope: "lab",
    counterparty: "EdTech innovation fund",
    opportunityId: "opp_asr",
    signedDaysAgo: 8,
    expiresIn: null,
    tags: ["grant", "asr"],
    notes: "Submitted version with the budget annex.",
    files: [{ name: "asr-application-final.pdf", kind: "pdf", note: "As submitted" }],
    updatedDaysAgo: 5,
    by: "usr_tahmina",
  },
  {
    id: "lib_fund_ict_award",
    title: "ICT Division grant award letter 2026",
    categoryId: "lcat_funding_document",
    entityScope: "lab",
    counterparty: "ICT Division",
    signedDaysAgo: 340,
    expiresIn: 25,
    tags: ["grant", "award"],
    notes: "Award terms end on the date shown. Request an extension in writing.",
    files: [{ name: "ict-award-letter.pdf", kind: "pdf", note: null }],
    updatedDaysAgo: 20,
    by: "usr_tanvir",
  },
  {
    id: "lib_disb_tranche1",
    title: "Disbursement request, first tranche",
    categoryId: "lcat_disbursement_form",
    entityScope: "lab",
    counterparty: "ICT Division",
    signedDaysAgo: 60,
    expiresIn: null,
    tags: ["grant", "bank"],
    notes: "Includes bank account details. Admins only.",
    confidential: true,
    files: [{ name: "tranche-1-disbursement-form.pdf", kind: "pdf", note: null }],
    updatedDaysAgo: 30,
    by: "usr_tanvir",
  },
  {
    id: "lib_invoice_daraz",
    title: "Invoice BMS-2026-0412 to Daraz Bangladesh",
    categoryId: "lcat_invoice",
    entityScope: "solutions",
    counterparty: "Daraz Bangladesh Ltd",
    signedDaysAgo: 25,
    expiresIn: null,
    tags: ["invoice", "client"],
    notes: "Seller dashboard work, October milestone. Scanned stamped copy attached.",
    files: [
      { name: "invoice-0412.pdf", kind: "pdf", note: "Issued copy" },
      { name: "invoice-0412-stamped.png", kind: "png", note: "Stamped by client accounts" },
    ],
    updatedDaysAgo: 15,
    by: "usr_farhan",
  },
  {
    id: "lib_other_tradelicence",
    title: "Trade licence 2026, Dhaka North City Corporation",
    categoryId: "lcat_other",
    entityScope: null,
    counterparty: "Dhaka North City Corporation",
    signedDaysAgo: 320,
    expiresIn: -20,
    tags: ["licence", "renewal"],
    notes: "Renewal is overdue. Applied again, receipt pending.",
    files: [{ name: "trade-licence-2026.pdf", kind: "pdf", note: null }],
    updatedDaysAgo: 1,
    by: "usr_tanvir",
  },
];

/** One document per category, with fake files registered so each version opens. */
export function createLibraryRows(): LibraryRow[] {
  return SEEDS.map((s) => {
    const createdAt = new Date(Date.parse(FIXTURE_NOW) - (s.updatedDaysAgo + 3) * 86_400_000).toISOString();
    const updatedAt = new Date(Date.parse(FIXTURE_NOW) - s.updatedDaysAgo * 86_400_000).toISOString();
    const by = personRef(s.by);
    const versions: LibraryVersion[] = s.files.map((f, i) => {
      const fileId = `fil_${s.id}_v${i + 1}`;
      const blob = f.kind === "png" ? fakePng() : fakePdf(`${s.title}, version ${i + 1}`);
      rememberBlob(blob, fileId);
      return {
        id: `lver_${s.id}_v${i + 1}`,
        fileId,
        version: i + 1,
        fileName: f.name,
        contentType: blob.type,
        size: blob.size,
        note: f.note,
        uploadedBy: by,
        uploadedAt: i === s.files.length - 1 ? updatedAt : createdAt,
      };
    });
    const history: LibraryHistoryEntry[] = [
      ...versions.slice(1).reverse().map((v) => ({ id: `lhist_${s.id}_v${v.version}`, action: "version_added" as const, oldValue: null, newValue: { version: v.version }, by, at: v.uploadedAt })),
      { id: `lhist_${s.id}_created`, action: "created" as const, oldValue: null, newValue: null, by, at: createdAt },
    ];
    return {
      id: s.id,
      title: s.title,
      categoryId: s.categoryId,
      entityScope: s.entityScope,
      counterparty: s.counterparty,
      projectId: s.projectId ?? null,
      opportunityId: s.opportunityId ?? null,
      signedOn: s.signedDaysAgo === null ? null : addDayKeys(LIBRARY_TODAY, -s.signedDaysAgo),
      expiresOn: s.expiresIn === null ? null : addDayKeys(LIBRARY_TODAY, s.expiresIn),
      tags: s.tags,
      notes: s.notes,
      confidential: s.confidential ?? false,
      versions: versions.reverse(),
      history,
      createdBy: by,
      createdAt,
      updatedAt,
      archivedAt: null,
      archivedBy: null,
    };
  });
}
