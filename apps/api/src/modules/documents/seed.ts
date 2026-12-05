import { schema } from "@big-brain/db";
import { dhakaDayKey } from "@big-brain/shared";
import { DOCUMENT_TYPES, SEEDS, SIGNATORIES, UPLOAD_SEEDS } from "@big-brain/api-client/modules/documents";
import { seedRows, type ModuleSeed } from "../../seed/types";
import { stableJson } from "./helpers";
import { LIBRARY_CATEGORY_SEEDS } from "./library-categories";

// Demo data for the documents module, from the api-client mock fixtures (same ids, references and dates).

const DRAFT_AT = Date.parse("2026-11-17T08:00:00Z");
const ENTITIES = ["solutions", "lab"] as const;

// Library demo documents. Fixture date is 2026-11-18; two expire within 30 days of it (3 and 10 Dec).
const LIBRARY_AT = Date.parse("2026-11-10T06:00:00Z");
const LIBRARY_DEMO: { cat: string; title: string; entity: "solutions" | "lab" | null; counterparty: string | null; projectId?: string; signedOn?: string; expiresOn?: string; tags: string[]; confidential?: boolean; fileName: string }[] = [
  { cat: "lcat_mou", title: "MoU with Dhaka University CSE", entity: "lab", counterparty: "Dhaka University", signedOn: "2026-02-01", expiresOn: "2028-02-01", tags: ["university", "research"], fileName: "mou-du-cse.pdf" },
  { cat: "lcat_nda", title: "NDA with Acme Textiles", entity: "solutions", counterparty: "Acme Textiles", projectId: "prj_scriptor", signedOn: "2026-03-10", expiresOn: "2026-12-03", tags: ["client", "nda"], fileName: "nda-acme.pdf" },
  { cat: "lcat_contract", title: "Scriptor development contract", entity: "solutions", counterparty: "Scriptor Publishing", projectId: "prj_scriptor", signedOn: "2026-01-15", expiresOn: "2027-01-14", tags: ["client"], fileName: "contract-scriptor.pdf" },
  { cat: "lcat_funding_application", title: "Innovation grant application", entity: "lab", counterparty: "ICT Division", signedOn: "2026-09-20", tags: ["grant"], fileName: "grant-application.pdf" },
  { cat: "lcat_funding_document", title: "Salary and equity terms", entity: null, counterparty: null, signedOn: "2026-06-01", tags: ["private"], confidential: true, fileName: "terms-confidential.pdf" },
  { cat: "lcat_disbursement_form", title: "Grant disbursement form, round 1", entity: "lab", counterparty: "ICT Division", signedOn: "2026-10-05", expiresOn: "2026-12-10", tags: ["grant"], fileName: "disbursement-1.pdf" },
  { cat: "lcat_invoice", title: "Cloud hosting invoice, October", entity: "solutions", counterparty: "CloudCo", signedOn: "2026-10-31", tags: ["invoice"], fileName: "invoice-oct.pdf" },
  { cat: "lcat_other", title: "Office lease summary", entity: null, counterparty: "Banani Properties", signedOn: "2025-12-01", expiresOn: "2027-11-30", tags: ["office"], fileName: "lease-summary.pdf" },
];

export const seed: ModuleSeed = async (ctx) => {
  const refPattern = /^[A-Z]+\/[A-Z]+\/(\d{4})\/(\d+)$/;

  // One counter per entity and year: the next number after the highest demo reference.
  const counters = new Map<string, { entityId: string; year: number; nextNumber: number }>();
  for (const s of SEEDS) {
    const m = s.ref?.match(refPattern);
    if (!m) continue;
    const key = `${s.entityId}/${m[1]}`;
    const next = Number(m[2]) + 1;
    const current = counters.get(key);
    if (!current || current.nextNumber < next) counters.set(key, { entityId: s.entityId, year: Number(m[1]), nextNumber: next });
  }

  const documents: (typeof schema.documents.$inferInsert)[] = [];
  const history: (typeof schema.documentHistory.$inferInsert)[] = [];
  for (const s of SEEDS) {
    const issuedAt = s.draft || !s.issued ? null : Date.parse(s.issued);
    const m = s.ref?.match(refPattern);
    const revokedAt = s.revoked ? Date.parse(s.revoked.at) : null;
    const createdAt = issuedAt ?? DRAFT_AT;
    const sha256 =
      issuedAt === null
        ? null
        : await ctx.sha256(
            stableJson({ referenceNo: s.ref, typeId: s.typeId, entityId: s.entityId, personId: s.personId, issuedAt: new Date(issuedAt).toISOString(), fields: s.fields }),
          );
    documents.push({
      id: s.id,
      documentTypeId: s.typeId,
      entityId: s.entityId,
      subjectUserId: s.personId,
      referenceNo: s.draft ? null : (s.ref ?? null),
      referenceKey: m ? `${s.entityId}/${m[1]}/${Number(m[2])}` : null,
      issueOn: issuedAt === null ? null : dhakaDayKey(issuedAt),
      data: s.fields,
      signatoryId: issuedAt === null ? null : `sig_${s.entityId}`,
      sha256,
      status: s.draft ? "draft" : s.revoked ? "revoked" : "issued",
      createdBy: s.issuedBy ?? "usr_tanvir",
      createdAt,
      updatedAt: revokedAt ?? createdAt,
      issuedBy: s.issuedBy ?? null,
      issuedAt,
      revokedBy: s.revoked?.by ?? null,
      revokedAt,
      revokeReason: s.revoked?.reason ?? null,
    });
    history.push({ id: `dhi_${s.id}_1`, documentId: s.id, action: "created", actorId: s.issuedBy ?? "usr_tanvir", at: createdAt });
    if (issuedAt !== null && s.issuedBy) {
      history.push({ id: `dhi_${s.id}_2`, documentId: s.id, action: "issued", newValue: { referenceNo: s.ref ?? null, sha256 }, actorId: s.issuedBy, at: issuedAt });
    }
    if (s.revoked && revokedAt !== null) {
      history.push({
        id: `dhi_${s.id}_3`,
        documentId: s.id,
        action: "revoked",
        oldValue: { status: "issued" },
        newValue: { status: "revoked", reason: s.revoked.reason },
        actorId: s.revoked.by,
        at: revokedAt,
      });
    }
  }

  const libFiles = LIBRARY_DEMO.map((d, i) => ({
    id: `fil_lib_${i + 1}`,
    r2Key: `library/fil_lib_${i + 1}`,
    filename: d.fileName,
    contentType: "application/pdf",
    sizeBytes: 120_000 + i * 1000,
    ownerModule: "library",
    uploadedBy: "usr_tanvir",
    createdAt: LIBRARY_AT,
    confirmedAt: LIBRARY_AT,
  }));
  const libDocs = LIBRARY_DEMO.map((d, i) => ({
    id: `ldoc_${i + 1}`,
    title: d.title,
    categoryId: d.cat,
    entityScope: d.entity,
    counterparty: d.counterparty,
    projectId: d.projectId ?? null,
    opportunityId: null,
    signedOn: d.signedOn ?? null,
    expiresOn: d.expiresOn ?? null,
    tags: d.tags,
    notes: null,
    confidential: d.confidential ?? false,
    currentFileId: `fil_lib_${i + 1}`,
    createdBy: "usr_tanvir",
    createdAt: LIBRARY_AT,
    updatedBy: "usr_tanvir",
    updatedAt: LIBRARY_AT + i * 60_000,
  }));

  return [
    seedRows(
      schema.documentTypes,
      DOCUMENT_TYPES.map((t, i) => ({
        id: t.id,
        key: t.id,
        name: t.name,
        templateKey: t.id,
        subject: "person" as const,
        description: t.description,
        department: t.department,
        fields: t.fields,
        entityIds: t.entityIds,
        sortOrder: i,
      })),
    ),
    seedRows(
      schema.signatories,
      ENTITIES.map((e) => ({ id: `sig_${e}`, entityId: e, name: SIGNATORIES[e].name, title: SIGNATORIES[e].title })),
    ),
    seedRows(
      schema.referenceCounters,
      [...counters.values()].map((c) => ({ entityId: c.entityId, documentTypeId: "all", year: c.year, nextNumber: c.nextNumber })),
    ),
    seedRows(schema.documents, documents),
    seedRows(schema.documentHistory, history),
    seedRows(
      schema.files,
      UPLOAD_SEEDS.map((u) => ({
        id: `fil_${u.id}`,
        r2Key: `person_file/fil_${u.id}`,
        filename: u.fileName,
        contentType: u.mimeType,
        sizeBytes: u.size,
        ownerModule: "person_file",
        uploadedBy: u.ownerId,
        createdAt: Date.parse(u.uploadedAt),
        confirmedAt: Date.parse(u.uploadedAt),
      })),
    ),
    seedRows(
      schema.personFiles,
      UPLOAD_SEEDS.map((u) => ({
        id: u.id,
        userId: u.ownerId,
        fileId: `fil_${u.id}`,
        title: u.title,
        kind: u.kind,
        uploadedBy: u.ownerId,
        uploadedAt: Date.parse(u.uploadedAt),
      })),
    ),
    seedRows(
      schema.libraryCategories,
      LIBRARY_CATEGORY_SEEDS.map((cat, i) => ({ id: cat.id, name: cat.name, position: i, retiredAt: null, createdAt: LIBRARY_AT, createdBy: null })),
    ),
    seedRows(schema.files, libFiles),
    seedRows(schema.libraryDocuments, libDocs),
    seedRows(
      schema.libraryDocumentFiles,
      libDocs.map((d, i) => ({ id: `ldf_${i + 1}`, documentId: d.id, fileId: `fil_lib_${i + 1}`, version: 1, note: null, uploadedBy: "usr_tanvir", uploadedAt: LIBRARY_AT })),
    ),
    seedRows(
      schema.libraryDocumentHistory,
      libDocs.map((d, i) => ({ id: `ldh_${i + 1}`, documentId: d.id, action: "created" as const, oldValue: null, newValue: { title: d.title }, changedBy: "usr_tanvir", changedAt: LIBRARY_AT })),
    ),
  ];
};
