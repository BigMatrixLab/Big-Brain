import { schema } from "@big-brain/db";
import { declineDocumentRequestBody, documentRequestBody } from "@big-brain/validation";
import { and, asc, desc, eq } from "drizzle-orm";
import { Hono } from "hono";
import { auditInsert } from "../../common/audit";
import { conflict, forbidden, invalid } from "../../common/errors";
import { kickDispatcher, notifyItems } from "../../common/notify";
import { apiOrigin } from "../../common/people";
import { requireLevel, requireViewer } from "../../common/session";
import { parseBody } from "../../common/validate";
import type { AppEnv } from "../../env";
import { newId } from "../../lib/ids";
import { findRequest, isRequestable, issuerIds, pendingRequest, toRequests } from "./requests";
import { loadTypes } from "./service";

// Asking for a letter or certificate (everyone), and declining one (Admins and Superadmins). Issuing one goes
// through POST /v1/documents/:id/issue with the request's id. Paths start with /v1; mounted under /api.
export const requestRoutes = new Hono<AppEnv>();

const req = schema.documentRequests;
const ISSUERS_ONLY = "Only Admins and Superadmins can decide document requests.";

/** "an employment certificate", "a salary certificate". */
const article = (name: string) => `${/^[aeiou]/i.test(name) ? "an" : "a"} ${name.toLowerCase()}`;

/** Your own requests, newest first: what is waiting and what happened to the rest. */
requestRoutes.get("/v1/me/document-requests", async (c) => {
  const viewer = requireViewer(c);
  const db = c.var.db;
  const rows = await db.select().from(req).where(eq(req.userId, viewer.id)).orderBy(desc(req.createdAt)).all();
  return c.json(await toRequests(db, apiOrigin(c), rows));
});

requestRoutes.post("/v1/me/document-requests", async (c) => {
  const viewer = requireViewer(c);
  const db = c.var.db;
  const input = await parseBody(c, documentRequestBody);
  if (!isRequestable(input.typeId)) invalid("Pick a document from the list.", { typeId: "invalid" });
  const type = (await loadTypes(db)).find((t) => t.id === input.typeId);
  if (!type) invalid("Pick a document from the list.", { typeId: "invalid" });
  const waiting = await db
    .select({ id: req.id })
    .from(req)
    .where(and(eq(req.userId, viewer.id), eq(req.documentTypeId, type.id), eq(req.status, "pending")))
    .get();
  if (waiting) conflict(`You already asked for ${article(type.name)}. Wait for it, or withdraw that request first.`);
  const now = Date.now();
  const id = newId("drq", now);
  const note = input.note?.trim() || null;
  const notices = await notifyItems(db, c.env, {
    recipientIds: await issuerIds(db),
    kind: "document_requested",
    title: `${viewer.name} asked for ${article(type.name)}`,
    body: input.purpose,
    link: "/documents/",
    actorId: viewer.id,
    email: {
      subject: `${viewer.name} asked for ${article(type.name)}`,
      text: `${viewer.name} asked for ${article(type.name)}.\nFor: ${input.purpose}${note ? `\nNote: ${note}` : ""}\n\nOpen Big-Matrix Ops and go to Documents to issue or decline it.`,
    },
  });
  await db.batch([
    db.insert(req).values({ id, userId: viewer.id, documentTypeId: type.id, purpose: input.purpose, note, status: "pending", createdAt: now, updatedAt: now }),
    auditInsert(db, c, {
      actorId: viewer.id,
      action: "document.requested",
      target: { type: "document", id, label: `${type.name} request` },
      details: `Asked for ${article(type.name)}: ${input.purpose}`,
    }),
    ...notices,
  ]);
  kickDispatcher(c.env, c.executionCtx);
  const row = await findRequest(db, id);
  return c.json((await toRequests(db, apiOrigin(c), row ? [row] : []))[0]);
});

requestRoutes.post("/v1/me/document-requests/:id/withdraw", async (c) => {
  const viewer = requireViewer(c);
  const db = c.var.db;
  const row = await pendingRequest(db, c.req.param("id"));
  if (row.userId !== viewer.id) forbidden("Only the person who asked can withdraw a request.");
  const now = Date.now();
  await db.batch([
    db.update(req).set({ status: "withdrawn", decidedAt: now, updatedAt: now }).where(and(eq(req.id, row.id), eq(req.status, "pending"))),
    auditInsert(db, c, { actorId: viewer.id, action: "document.request_withdrawn", target: { type: "document", id: row.id, label: "Document request" }, details: "Withdrew their request" }),
  ]);
  return c.json((await toRequests(db, apiOrigin(c), [{ ...row, status: "withdrawn", decidedAt: now, updatedAt: now }]))[0]);
});

/** Admins and Superadmins: requests waiting (oldest first), then the rest (newest first). */
requestRoutes.get("/v1/document-requests", async (c) => {
  requireLevel(c, "admin", ISSUERS_ONLY);
  const db = c.var.db;
  const status = c.req.query("status") === "pending" ? "pending" : null;
  const rows = status
    ? await db.select().from(req).where(eq(req.status, "pending")).orderBy(asc(req.createdAt)).all()
    : await db.select().from(req).orderBy(desc(req.createdAt)).limit(200).all();
  return c.json(await toRequests(db, apiOrigin(c), rows));
});

requestRoutes.post("/v1/document-requests/:id/decline", async (c) => {
  const viewer = requireLevel(c, "admin", ISSUERS_ONLY);
  const db = c.var.db;
  const row = await pendingRequest(db, c.req.param("id"));
  if (row.userId === viewer.id) forbidden("You cannot decline your own request. Withdraw it instead.");
  const { reason } = await parseBody(c, declineDocumentRequestBody);
  const type = (await loadTypes(db)).find((t) => t.id === row.documentTypeId);
  const aWhat = article(type?.name ?? "document");
  const now = Date.now();
  const notices = await notifyItems(db, c.env, {
    recipientIds: [row.userId],
    kind: "document_request_declined",
    title: `${viewer.name} declined your request for ${aWhat}`,
    body: reason,
    link: "/documents/",
    actorId: viewer.id,
    email: { subject: `Your request for ${aWhat} was declined`, text: `${viewer.name} declined your request for ${aWhat}.\nReason: ${reason}\n\nOpen Big-Matrix Ops and go to Documents to ask again.` },
  });
  await db.batch([
    db.update(req).set({ status: "declined", decidedBy: viewer.id, decidedAt: now, declineReason: reason, updatedAt: now }).where(and(eq(req.id, row.id), eq(req.status, "pending"))),
    auditInsert(db, c, { actorId: viewer.id, action: "document.request_declined", target: { type: "document", id: row.id, label: `${type?.name ?? "Document"} request` }, details: `Reason: ${reason}` }),
    ...notices,
  ]);
  kickDispatcher(c.env, c.executionCtx);
  return c.json((await toRequests(db, apiOrigin(c), [{ ...row, status: "declined", decidedBy: viewer.id, decidedAt: now, declineReason: reason, updatedAt: now }]))[0]);
});
