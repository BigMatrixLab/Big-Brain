import { schema, type Db } from "@big-brain/db";
import type {
  DashboardDocument,
  DashboardDocumentKind,
  DocumentFields,
  DocumentHubQuery,
  DocumentRecord,
  DocumentSignatory,
  DocumentType,
  DocumentVerification,
  EntityId,
  PersonRef,
  UploadedDocument,
} from "@big-brain/types";
import { holderInitials } from "@big-brain/api-client/modules/documents";
import { dhakaDayKey } from "@big-brain/shared";
import { and, desc, eq, inArray, isNotNull, isNull, ne, sql, type SQL } from "drizzle-orm";
import { loadPersonRefs, refOrPlaceholder } from "../../common/people";
import { changesFor, projectFilesFor } from "./hub";
import type { Viewer } from "../../common/session";
import { titleFor, typeMap } from "./helpers";

// For the projects module's Files tab: the organisation files linked to one project.
export { projectDocuments } from "./hub";

// Reads for the Document Hub: types, records, My documents, verify, and what the dashboards show.

export type DocRow = typeof schema.documents.$inferSelect;
export type SignatoryMap = Map<string, DocumentSignatory & { entityId: string }>;

const iso = (ms: number | null): string | null => (ms === null ? null : new Date(ms).toISOString());

export async function loadTypes(db: Db): Promise<DocumentType[]> {
  const rows = await db.select().from(schema.documentTypes).orderBy(schema.documentTypes.sortOrder).all();
  return rows.map((r) => ({
    id: r.id as DocumentType["id"],
    name: r.name,
    description: r.description,
    department: r.department,
    // "client" is an old value that was never used: anything but "person" is not tied to a person.
    subject: r.subject === "person" ? "person" : "none",
    ...(r.partyField ? { partyField: r.partyField } : {}),
    fields: r.fields as DocumentType["fields"],
    entityIds: r.entityIds as EntityId[],
  }));
}

export async function loadSignatories(db: Db): Promise<SignatoryMap> {
  const rows = await db.select().from(schema.signatories).all();
  return new Map(rows.map((r) => [r.id, { name: r.name, title: r.title, entityId: r.entityId }]));
}

/** Signatory of an entity as the contract shows it. */
export function signatoryFor(all: SignatoryMap, entityId: string): { id: string; name: string; title: string } | undefined {
  for (const [id, s] of all) if (s.entityId === entityId) return { id, name: s.name, title: s.title };
  return undefined;
}

/** The signer copied onto an issued document at issue time. */
function snapshotOf(r: DocRow): DocumentSignatory {
  return { userId: r.signatoryUserId as string, name: r.signatoryName ?? "", title: r.signatoryTitle ?? "", signatureFileId: r.signatorySignatureFileId };
}

/** Maps rows to the contract: 3 queries however many rows (types, signatories, people). */
export async function toRecords(db: Db, origin: string, rows: DocRow[], audited: ReadonlySet<string> = new Set()): Promise<DocumentRecord[]> {
  if (rows.length === 0) return [];
  const [types, signatories, refs] = await Promise.all([
    loadTypes(db),
    loadSignatories(db),
    loadPersonRefs(db, origin, rows.flatMap((r) => [r.subjectUserId, r.issuedBy, r.revokedBy].filter((v): v is string => !!v))),
  ]);
  const byType = typeMap(types);
  return rows.map((r) => {
    const type = byType.get(r.documentTypeId);
    const typeName = type?.name ?? r.documentTypeId;
    const sig = r.signatoryId ? signatories.get(r.signatoryId) : undefined;
    const record: DocumentRecord = {
      id: r.id,
      typeId: r.documentTypeId as DocumentRecord["typeId"],
      typeName,
      title: titleFor(r.documentTypeId, typeName, r.data, type?.partyField),
      templateId: r.entityId ? `${r.entityId}/${r.documentTypeId}` : null,
      entityId: r.entityId as EntityId | null,
      person: r.subjectUserId ? refOrPlaceholder(refs, r.subjectUserId) : null,
      fields: r.data,
      referenceNumber: r.referenceNo,
      status: r.status === "superseded" ? "revoked" : r.status,
      createdAt: iso(r.createdAt) as string,
      updatedAt: iso(r.updatedAt) as string,
      issuedAt: iso(r.issuedAt),
      issuedBy: r.issuedBy ? refOrPlaceholder(refs, r.issuedBy) : null,
      signatory: r.status === "draft" ? null : r.signatoryUserId ? snapshotOf(r) : sig ? { name: sig.name, title: sig.title } : null,
      revokedAt: iso(r.revokedAt),
      revokedBy: r.revokedBy ? refOrPlaceholder(refs, r.revokedBy) : null,
      revokedReason: r.revokeReason,
    };
    if (audited.has(r.id)) record.viewAudited = true;
    return record;
  });
}

export function newestFirst(a: DocumentRecord, b: DocumentRecord): number {
  return (b.issuedAt ?? b.updatedAt).localeCompare(a.issuedAt ?? a.updatedAt);
}

/** A live (not discarded) document by id. */
export async function findDocument(db: Db, id: string): Promise<DocRow | undefined> {
  return db.select().from(schema.documents).where(and(eq(schema.documents.id, id), isNull(schema.documents.deletedAt))).get();
}

/** Every live document matching the filters, newest first. Admin and Superadmin only (the route checks). */
export async function listHub(db: Db, origin: string, query: DocumentHubQuery): Promise<DocumentRecord[]> {
  const where: SQL[] = [isNull(schema.documents.deletedAt)];
  if (query.entity && query.entity !== "all") where.push(eq(schema.documents.entityId, query.entity));
  if (query.type) where.push(eq(schema.documents.documentTypeId, query.type));
  if (query.personId) where.push(eq(schema.documents.subjectUserId, query.personId));
  if (query.status) where.push(eq(schema.documents.status, query.status));
  const rows = await db.select().from(schema.documents).where(and(...where)).all();
  const records = (await toRecords(db, origin, rows)).sort(newestFirst);
  const q = query.q?.trim().toLowerCase();
  if (!q) return records;
  // The party (payee, client, vendor) of documents not tied to a person matches too.
  const party = new Map(rows.map((r) => [r.id, r.clientName ?? ""]));
  return records.filter((d) => [d.title, d.referenceNumber ?? "", d.person?.name ?? "", party.get(d.id) ?? ""].join(" ").toLowerCase().includes(q));
}

export async function listUploads(db: Db, origin: string, userId: string): Promise<UploadedDocument[]> {
  const rows = await db
    .select({ p: schema.personFiles, f: schema.files })
    .from(schema.personFiles)
    .innerJoin(schema.files, eq(schema.files.id, schema.personFiles.fileId))
    .where(and(eq(schema.personFiles.userId, userId), isNull(schema.personFiles.deletedAt), isNull(schema.personFiles.archivedAt)))
    .orderBy(desc(schema.personFiles.uploadedAt))
    .all();
  if (rows.length === 0) return [];
  const refs = await loadPersonRefs(db, origin, [userId]);
  const owner = refOrPlaceholder(refs, userId);
  return rows.map(({ p, f }) => ({
    id: p.id,
    title: p.title,
    kind: p.kind,
    fileName: f.filename,
    size: f.sizeBytes,
    mimeType: f.contentType,
    uploadedAt: new Date(p.uploadedAt).toISOString(),
    owner,
    fileId: f.id,
  }));
}

/** My issued and revoked documents, never drafts, my uploads, and organisation files of my projects. */
export async function myDocuments(db: Db, origin: string, userId: string, viewer?: Viewer) {
  const rows = await db
    .select()
    .from(schema.documents)
    .where(and(eq(schema.documents.subjectUserId, userId), ne(schema.documents.status, "draft"), isNull(schema.documents.deletedAt)))
    .all();
  const [documents, uploads, changes, projectFiles] = await Promise.all([
    toRecords(db, origin, rows),
    listUploads(db, origin, userId),
    changesFor(db, origin, userId),
    viewer ? projectFilesFor(db, origin, viewer) : Promise.resolve(undefined),
  ]);
  // A Superadmin renamed or moved one of my files: the notice says what, who and when.
  for (const upload of uploads) {
    const list = changes.get(upload.id);
    if (list) upload.changes = list;
  }
  return { documents: documents.sort(newestFirst), uploads, ...(projectFiles ? { projectFiles } : {}) };
}

/** Dhaka calendar year of a UTC instant, for reference numbers. */
export function dhakaYear(ms: number): number {
  return Number(dhakaDayKey(ms).slice(0, 4));
}

/** The reference the next issue for this entity would get: BMS/HR/2026/0142. One sequence per entity and year. */
export async function peekReference(db: Db, entityId: string, department: string, now = Date.now()) {
  const year = dhakaYear(now);
  const [entity, counter] = await Promise.all([
    db.select({ prefix: schema.entities.referencePrefix }).from(schema.entities).where(eq(schema.entities.id, entityId)).get(),
    db
      .select()
      .from(schema.referenceCounters)
      .where(and(eq(schema.referenceCounters.entityId, entityId), eq(schema.referenceCounters.documentTypeId, "all"), eq(schema.referenceCounters.year, year)))
      .get(),
  ]);
  const prefix = entity?.prefix ?? entityId.toUpperCase();
  const number = counter?.nextNumber ?? 1;
  return { year, number, reference: `${prefix}/${department}/${year}/${String(number).padStart(4, "0")}` };
}

/**
 * Public verify. Null for an unknown reference. Holder initials only, never content: the person's, or
 * for documents not tied to a person the party's (payee, client, vendor), or empty when there is neither.
 */
export async function verifyReference(db: Db, referenceNumber: string): Promise<DocumentVerification | null> {
  const ref = referenceNumber.trim().toUpperCase();
  if (!ref || ref.length > 40) return null;
  const row = await db
    .select({ d: schema.documents, e: schema.entities, t: schema.documentTypes, holder: schema.users.name })
    .from(schema.documents)
    .innerJoin(schema.entities, eq(schema.entities.id, schema.documents.entityId))
    .innerJoin(schema.documentTypes, eq(schema.documentTypes.id, schema.documents.documentTypeId))
    .leftJoin(schema.users, eq(schema.users.id, schema.documents.subjectUserId))
    .where(and(eq(schema.documents.referenceNo, ref), isNull(schema.documents.deletedAt), isNotNull(schema.documents.issuedAt), ne(schema.documents.status, "draft")))
    .get();
  if (!row || row.d.issuedAt === null) return null;
  const revoked = row.d.status !== "issued";
  return {
    referenceNumber: ref,
    valid: !revoked,
    status: revoked ? "revoked" : "issued",
    typeName: row.t.name,
    entityId: row.e.id as EntityId,
    entityName: row.e.legalName,
    issuedAt: new Date(row.d.issuedAt).toISOString(),
    holderInitials: holderInitials(row.holder ?? row.d.clientName ?? ""),
    revokedAt: iso(row.d.revokedAt),
  };
}

/**
 * Recently issued documents for the dashboards, newest first. Only documents issued to a person
 * (`DashboardDocument.issuedTo` is a person); vouchers, invoices and orders are left out. `sinceMs` limits to documents issued
 * at or after that instant. Two queries.
 */
export async function recentDocuments(db: Db, origin: string, limit: number, entity?: EntityId, sinceMs?: number): Promise<DashboardDocument[]> {
  const where: SQL[] = [isNull(schema.documents.deletedAt), isNotNull(schema.documents.issuedAt), inArray(schema.documents.status, ["issued", "revoked"])];
  if (entity) where.push(eq(schema.documents.entityId, entity));
  if (sinceMs !== undefined) where.push(sql`${schema.documents.issuedAt} >= ${sinceMs}`);
  const rows = await db
    .select({ d: schema.documents, typeName: schema.documentTypes.name })
    .from(schema.documents)
    .innerJoin(schema.documentTypes, eq(schema.documentTypes.id, schema.documents.documentTypeId))
    .where(and(...where))
    .orderBy(desc(schema.documents.issuedAt))
    .limit(limit)
    .all();
  const refs = await loadPersonRefs(db, origin, rows.flatMap(({ d }) => (d.subjectUserId ? [d.subjectUserId] : [])));
  return rows.flatMap(({ d, typeName }) => {
    if (!d.entityId || !d.subjectUserId || !d.referenceNo || d.issuedAt === null) return [];
    const person: PersonRef = refOrPlaceholder(refs, d.subjectUserId);
    return [
      {
        id: d.id,
        title: titleFor(d.documentTypeId, typeName, d.data as DocumentFields),
        kind: d.documentTypeId as DashboardDocumentKind,
        referenceNumber: d.referenceNo,
        entityId: d.entityId as EntityId,
        issuedAt: new Date(d.issuedAt).toISOString(),
        issuedTo: person,
      },
    ];
  });
}

export { searchDocuments } from "./search";

export { historyForPerson as documentHistoryForPerson } from "./timeline";
