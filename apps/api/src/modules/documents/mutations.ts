import { schema, type Db } from "@big-brain/db";
import type { DocumentFields, DocumentPrefill, DocumentType, EntityId } from "@big-brain/types";
import { validateDocumentFields } from "@big-brain/api-client/modules/documents";
import { dhakaDayKey } from "@big-brain/shared";
import { and, eq } from "drizzle-orm";
import type { BatchItem } from "drizzle-orm/batch";
import type { Context } from "hono";
import { auditInsert } from "../../common/audit";
import { conflict, forbidden, invalid, notFound } from "../../common/errors";
import { loadPeople } from "../../common/people";
import { kickDispatcher, notifyItems } from "../../common/notify";
import type { Viewer } from "../../common/session";
import type { AppEnv } from "../../env";
import { sha256Hex } from "../../lib/crypto";
import { newId } from "../../lib/ids";
import { currentMonthlySalaryPoisha } from "../finance/service";
import { stableJson, titleFor, typeMap } from "./helpers";
import { findDocument, loadSignatories, loadTypes, peekReference, signatoryFor, type DocRow } from "./service";

// Writes for the Document Hub: drafts, issue, revoke. Every write that must hold together is one db.batch().

/** The Finance module's salary lookup. Null when none is set or Finance cannot answer. Never log it. */
async function salaryOf(db: Db, userId: string): Promise<number | null> {
  try {
    return await currentMonthlySalaryPoisha(db, userId);
  } catch {
    return null;
  }
}

/** Splits a gross salary (poisha) into basic 60%, house rent 30% and the rest medical, in whole taka. */
function salarySplit(gross: number) {
  const basic = Math.floor((gross * 3) / 500) * 100;
  const houseRent = Math.floor((gross * 3) / 1000) * 100;
  return { basic, houseRent, medical: gross - basic - houseRent };
}

function typeOrInvalid(types: DocumentType[], typeId: string): DocumentType {
  return typeMap(types).get(typeId) ?? invalid("Choose a document type from the list.");
}

/** Salary certificates and payslips reveal pay: only Superadmins may prepare or issue them (owner, 2026-11-21). */
const SUPERADMIN_ONLY_TYPES = new Set(["salary-certificate", "payslip"]);

function assertMayUseType(viewer: Viewer, typeId: string): void {
  if (SUPERADMIN_ONLY_TYPES.has(typeId) && viewer.level !== "superadmin") forbidden("Only Superadmins can prepare or issue this document.");
}

function assertTemplate(type: DocumentType, entityId: string | null | undefined): void {
  if (entityId && !type.entityIds.includes(entityId as EntityId)) invalid("This entity has no template for that document type yet.");
}

async function userRow(db: Db, id: string) {
  return db.select({ id: schema.users.id, name: schema.users.name, status: schema.users.status }).from(schema.users).where(eq(schema.users.id, id)).get();
}

/** Field values from the person's profile and Finance records. Audited, because it reads their records. */
export async function prefill(
  c: Context<AppEnv>,
  viewer: Viewer,
  origin: string,
  input: { typeId: string; entityId: EntityId; personId: string },
): Promise<DocumentPrefill> {
  const db = c.var.db;
  const types = await loadTypes(db);
  const type = typeOrInvalid(types, input.typeId);
  assertMayUseType(viewer, type.id);
  assertTemplate(type, input.entityId);
  const person = (await loadPeople(db, origin, [input.personId])).get(input.personId) ?? notFound("That person");
  const [gross, signatories, next] = await Promise.all([salaryOf(db, person.id), loadSignatories(db), peekReference(db, input.entityId, type.department)]);
  const values: DocumentFields = {
    position: person.title ?? person.role.name,
    joiningDate: dhakaDayKey(person.joinedAt),
  };
  if (gross !== null) Object.assign(values, { monthlySalary: gross, ...salarySplit(gross) });
  const fields: DocumentFields = {};
  for (const def of type.fields) {
    const value = values[def.id];
    if (def.prefilled && value !== undefined) fields[def.id] = value;
  }
  const sig = signatoryFor(signatories, input.entityId);
  await auditInsert(db, c, {
    actorId: viewer.id,
    action: "document.viewed",
    target: { type: "person", id: person.id, label: person.name },
    details: `Read profile and pay records to prefill ${type.name.toLowerCase()}`,
  });
  return { fields, nextReferenceNumber: next.reference, signatory: { name: sig?.name ?? "", title: sig?.title ?? "" } };
}

interface DraftInput {
  typeId: string;
  entityId?: EntityId | null;
  personId?: string | null;
  fields: DocumentFields;
}

/** Creates a draft, or updates one (`id`). Drafts need not be complete. */
export async function saveDraft(db: Db, viewer: Viewer, input: DraftInput, id?: string): Promise<string> {
  const types = await loadTypes(db);
  const type = typeOrInvalid(types, input.typeId);
  assertMayUseType(viewer, type.id);
  assertTemplate(type, input.entityId);
  if (input.personId && !(await userRow(db, input.personId))) notFound("That person");
  const now = Date.now();
  const values = {
    documentTypeId: type.id,
    entityId: input.entityId ?? null,
    subjectUserId: input.personId ?? null,
    data: input.fields,
    updatedAt: now,
  };
  const meta = { typeId: type.id, entityId: input.entityId ?? null, personId: input.personId ?? null };
  if (id) {
    const draft = await findDocument(db, id);
    if (!draft) notFound("That document");
    if (draft.status !== "draft") conflict("Only drafts can be changed. Issued documents are locked.");
    await db.batch([
      db.update(schema.documents).set(values).where(and(eq(schema.documents.id, id), eq(schema.documents.status, "draft"))),
      db.insert(schema.documentHistory).values({ id: newId("dhi", now), documentId: id, action: "draft_saved", newValue: meta, actorId: viewer.id, at: now }),
    ]);
    return id;
  }
  const docId = newId("doc", now);
  await db.batch([
    db.insert(schema.documents).values({ id: docId, ...values, status: "draft", createdBy: viewer.id, createdAt: now }),
    db.insert(schema.documentHistory).values({ id: newId("dhi", now), documentId: docId, action: "created", newValue: meta, actorId: viewer.id, at: now }),
  ]);
  return docId;
}

/** Discard (soft delete) or restore a draft, with history. */
export async function setDraftDiscarded(db: Db, viewer: Viewer, id: string, discard: boolean): Promise<void> {
  const row = await db.select().from(schema.documents).where(eq(schema.documents.id, id)).get();
  if (!row) notFound("That draft");
  if (row.status !== "draft") invalid(discard ? "Only drafts can be discarded. Revoke an issued document instead." : "Only drafts can be restored.");
  const now = Date.now();
  await db.batch([
    db
      .update(schema.documents)
      .set({ deletedAt: discard ? now : null, deletedBy: discard ? viewer.id : null, updatedAt: now })
      .where(eq(schema.documents.id, id)),
    db.insert(schema.documentHistory).values({ id: newId("dhi", now), documentId: id, action: discard ? "discarded" : "restored", actorId: viewer.id, at: now }),
  ]);
}

const isUniqueViolation = (error: unknown): boolean => /UNIQUE|constraint/i.test(String((error as Error)?.message ?? error));

/**
 * Issues a draft in ONE batch: reference counter, the document row (reference, sha256, locked), history,
 * audit log, and the notification. Retries when another issue took the same number first.
 * `extra` statements join the same batch, so a caller's link to the document (Finance payroll's
 * payslip) is written together with the issue or not at all.
 */
export async function issueDocument(c: Context<AppEnv>, viewer: Viewer, id: string, fieldsOverride?: DocumentFields, extra: BatchItem<"sqlite">[] = []): Promise<DocRow> {
  const db = c.var.db;
  const draft = await findDocument(db, id);
  if (!draft) notFound("That document");
  if (draft.status !== "draft") conflict("This document is already issued. Issued documents are locked.");
  if (!draft.entityId || !draft.subjectUserId) invalid("Choose the entity and the person before you issue.");
  const types = await loadTypes(db);
  const type = typeOrInvalid(types, draft.documentTypeId);
  assertMayUseType(viewer, type.id);
  assertTemplate(type, draft.entityId);
  const person = (await userRow(db, draft.subjectUserId)) ?? notFound("That person");
  if (person.status === "invited" && type.id !== "offer-letter" && type.id !== "appointment-letter") {
    invalid(`${person.name} has not joined yet. Issue an offer or appointment letter first.`);
  }
  const fields = fieldsOverride ?? draft.data;
  const problems = validateDocumentFields(type, fields);
  if (Object.keys(problems).length > 0) invalid("Some fields need fixing before you issue.", { fields: problems });
  const signatory = signatoryFor(await loadSignatories(db), draft.entityId);
  if (!signatory) invalid("This entity has no signatory yet. Add one before you issue.");
  const title = titleFor(type.id, type.name, fields);

  for (let attempt = 0; attempt < 3; attempt++) {
    const now = Date.now();
    const next = await peekReference(db, draft.entityId, type.department, now);
    const sha256 = await sha256Hex(
      stableJson({ referenceNo: next.reference, typeId: type.id, entityId: draft.entityId, personId: person.id, issuedAt: new Date(now).toISOString(), fields }),
    );
    const notify = await notifyItems(db, c.env, {
      recipientIds: [person.id],
      kind: "document_issued",
      title: `${title} issued to you`,
      body: `Reference ${next.reference}`,
      // The Documents page is gone: payslips sit under My salary, everything else in Settings, Documents.
      link: type.id === "payslip" ? "/finance/salary/" : "/settings/?tab=documents",
      actorId: viewer.id,
      email: {
        subject: `${title} issued to you`,
        text: `Hello ${person.name},\n\nYour ${title.toLowerCase()} has been issued with reference ${next.reference}.\nOpen Big Brain and go to ${type.id === "payslip" ? "Finance, My salary" : "Settings, Documents"} to view it.`,
      },
    });
    const statements: BatchItem<"sqlite">[] = [
      db
        .insert(schema.referenceCounters)
        .values({ entityId: draft.entityId, documentTypeId: "all", year: next.year, nextNumber: next.number + 1 })
        .onConflictDoUpdate({
          target: [schema.referenceCounters.entityId, schema.referenceCounters.documentTypeId, schema.referenceCounters.year],
          set: { nextNumber: next.number + 1 },
          setWhere: eq(schema.referenceCounters.nextNumber, next.number),
        }),
      db
        .update(schema.documents)
        .set({
          referenceNo: next.reference,
          referenceKey: `${draft.entityId}/${next.year}/${next.number}`,
          issueOn: dhakaDayKey(now),
          data: fields,
          signatoryId: signatory.id,
          sha256,
          status: "issued",
          issuedBy: viewer.id,
          issuedAt: now,
          updatedAt: now,
        })
        .where(and(eq(schema.documents.id, id), eq(schema.documents.status, "draft"))),
      db.insert(schema.documentHistory).values({
        id: newId("dhi", now),
        documentId: id,
        action: "issued",
        newValue: { referenceNo: next.reference, sha256 },
        actorId: viewer.id,
        at: now,
      }),
      auditInsert(db, c, {
        actorId: viewer.id,
        action: "document.issued",
        target: { type: "document", id, label: `${title} ${next.reference}` },
        details: `Issued to ${person.name}`,
        metadata: { referenceNo: next.reference, sha256 },
      }),
      ...notify,
      ...extra,
    ];
    try {
      await db.batch(statements as [BatchItem<"sqlite">, ...BatchItem<"sqlite">[]]);
    } catch (error) {
      if (attempt < 2 && isUniqueViolation(error)) continue;
      throw error;
    }
    kickDispatcher(c.env, c.executionCtx);
    break;
  }
  return (await findDocument(db, id)) ?? notFound("That document");
}

/** Revokes an issued document for good. Reason is at least 10 characters (the route validates). */
export async function revokeDocument(c: Context<AppEnv>, viewer: Viewer, id: string, reason: string): Promise<DocRow> {
  const db = c.var.db;
  const doc = await findDocument(db, id);
  if (!doc) notFound("That document");
  if (doc.status !== "issued") invalid(doc.status === "revoked" ? "This document is already revoked." : "Only issued documents can be revoked.");
  const types = await loadTypes(db);
  const title = titleFor(doc.documentTypeId, typeMap(types).get(doc.documentTypeId)?.name ?? doc.documentTypeId, doc.data);
  const now = Date.now();
  await db.batch([
    db
      .update(schema.documents)
      .set({ status: "revoked", revokedAt: now, revokedBy: viewer.id, revokeReason: reason, updatedAt: now })
      .where(and(eq(schema.documents.id, id), eq(schema.documents.status, "issued"))),
    db.insert(schema.documentHistory).values({
      id: newId("dhi", now),
      documentId: id,
      action: "revoked",
      oldValue: { status: "issued" },
      newValue: { status: "revoked", reason },
      actorId: viewer.id,
      at: now,
    }),
    auditInsert(db, c, {
      actorId: viewer.id,
      action: "document.revoked",
      target: { type: "document", id, label: `${title} ${doc.referenceNo ?? ""}`.trim() },
      details: `Reason: ${reason}`,
    }),
  ]);
  return (await findDocument(db, id)) ?? notFound("That document");
}
