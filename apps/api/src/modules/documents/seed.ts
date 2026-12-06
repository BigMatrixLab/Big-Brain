import { schema } from "@big-brain/db";
import { dhakaDayKey } from "@big-brain/shared";
import type { DocumentType } from "@big-brain/types";
import { DOCUMENT_TYPES, SEEDS, SIGNATORIES, UPLOAD_SEEDS } from "@big-brain/api-client/modules/documents";
import { LIBRARY_SEEDS } from "@big-brain/api-client/modules/documents-hub";
import { seedRows, type ModuleSeed } from "../../seed/types";
import { partyOf, stableJson } from "./helpers";

// Demo data for the documents module, from the api-client mock fixtures (same ids, references and dates).

const DRAFT_AT = Date.parse("2026-11-17T08:00:00Z");
const ENTITIES = ["solutions", "lab"] as const;

export const seed: ModuleSeed = async (ctx) => {
  const typeById = new Map<string, DocumentType>(DOCUMENT_TYPES.map((t) => [t.id, t]));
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
    const type = typeById.get(s.typeId);
    const party = type ? partyOf(type, s.fields) : null;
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
      subjectUserId: s.personId ?? null,
      clientName: party,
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

  return [
    seedRows(
      schema.documentTypes,
      DOCUMENT_TYPES.map((t, i) => ({
        id: t.id,
        key: t.id,
        name: t.name,
        templateKey: t.id,
        subject: t.subject,
        partyField: t.partyField ?? null,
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
    // Organisation files: one stored file each (version 1) and their tags.
    seedRows(
      schema.files,
      LIBRARY_SEEDS.map((l) => ({
        id: `fil_${l.id}`,
        r2Key: `library_file/fil_${l.id}`,
        filename: l.file.fileName,
        contentType: l.file.mimeType,
        sizeBytes: l.file.size,
        ownerModule: "library_file",
        uploadedBy: l.createdBy,
        createdAt: Date.parse(l.createdAt),
        confirmedAt: Date.parse(l.createdAt),
      })),
    ),
    seedRows(
      schema.libraryItems,
      LIBRARY_SEEDS.map((l) => ({
        id: l.id,
        title: l.title,
        categoryId: l.categoryId,
        entity: l.entity,
        counterparty: l.counterparty ?? null,
        personId: l.personId ?? null,
        projectId: l.projectId ?? null,
        opportunityId: l.opportunityId ?? null,
        signedOn: l.signedOn ?? null,
        expiresOn: l.expiresOn ?? null,
        notes: l.notes ?? null,
        confidential: l.confidential ?? false,
        createdBy: l.createdBy,
        createdAt: Date.parse(l.createdAt),
        updatedAt: Date.parse(l.createdAt),
      })),
    ),
    seedRows(
      schema.libraryFiles,
      LIBRARY_SEEDS.map((l) => ({ id: `lbf_${l.id}`, itemId: l.id, fileId: `fil_${l.id}`, version: 1, uploadedBy: l.createdBy, uploadedAt: Date.parse(l.createdAt) })),
    ),
    seedRows(
      schema.documentTagLinks,
      LIBRARY_SEEDS.flatMap((l) => l.tags.map((tag) => ({ itemKind: "library", itemId: l.id, tag }))),
    ),
  ];
};
