import { schema, type Db } from "@big-brain/db";
import { homeRoutes } from "@big-brain/shared";
import { and, desc, eq, inArray, isNull } from "drizzle-orm";
import { eventId, olderThan, type TimelineOptions, type TimelineRow } from "../../common/timeline";

// Issued and revoked documents about a person, as timeline rows (docs/01-product/connected-plan.md, Phase 4).
// Callers check the Documents tab rule: Superadmins and the person. Never the document content.

/** `inHub` is true when the viewer opens documents in the Document Hub (Admins and Superadmins). (1 query) */
export async function historyForPerson(db: Db, personId: string, inHub: boolean, opts: TimelineOptions): Promise<TimelineRow[]> {
  const h = schema.documentHistory;
  const d = schema.documents;
  const found = await db
    .select({ id: h.id, at: h.at, action: h.action, actorId: h.actorId, documentId: d.id, referenceNo: d.referenceNo })
    .from(h)
    .innerJoin(d, eq(d.id, h.documentId))
    .where(and(eq(d.subjectUserId, personId), isNull(d.deletedAt), inArray(h.action, ["issued", "revoked"]), olderThan(opts.before, "document", h.at, h.id)))
    .orderBy(desc(h.at), desc(h.id))
    .limit(opts.limit + 1)
    .all();
  return found.map((e) => ({
    id: eventId("document", e.id),
    at: e.at,
    kind: "document",
    summary: `${e.action === "issued" ? "issued" : "revoked"} document ${e.referenceNo ?? ""}`.trim(),
    actorId: e.actorId,
    href: homeRoutes.document(e.documentId, inHub),
  }));
}
