import { schema, type Db } from "@big-brain/db";
import { FUND_STAGE_LABEL, type FundStageKey } from "@big-brain/shared";
import type { FundOpportunityDetail, FundOpportunityEvent, FundOpportunityFile, FundOpportunityFileKind } from "@big-brain/types";
import { addFundOpportunityFileInput } from "@big-brain/validation";
import { and, desc, eq } from "drizzle-orm";
import { Hono, type Context } from "hono";
import { invalid, notFound } from "../../common/errors";
import { registerFileAccess } from "../../common/files";
import { loadPersonRefs, refOrPlaceholder } from "../../common/people";
import { isSuperadmin } from "../../common/permissions";
import { requireLevel } from "../../common/session";
import { parseBody } from "../../common/validate";
import type { AppEnv } from "../../env";
import { newId } from "../../lib/ids";
import { loadOpportunity } from "./queries";
import { history, liveRow } from "./routes";
// Registers the "fund-deadlines" job.
import "./jobs";

// A funding call's detail panel: its files and history (docs/07-api, "Fund tracker"). Superadmin only.
export const routes = new Hono<AppEnv>();

const ONLY = "Only Superadmins can use the Fund tracker.";
const FILE_KIND_LABEL: Record<FundOpportunityFileKind, string> = { call: "Call document", draft: "Draft", submitted: "Submitted application", other: "File" };
const FIELD_LABEL: Record<string, string> = {
  title: "title",
  funder: "funder",
  type: "type",
  entityScope: "entity",
  amountPoisha: "amount",
  closesOn: "deadline",
  link: "link",
  ownerId: "owner",
  assigneeIds: "team",
  projectId: "project",
  notes: "notes",
};

// Files on a call are read by Superadmins only, through short-lived signed links.
registerFileAccess("fund_call", async (_c, viewer) => isSuperadmin(viewer));

type Json = Record<string, unknown> | null;

function stageName(value: unknown): string {
  return typeof value === "string" && value in FUND_STAGE_LABEL ? FUND_STAGE_LABEL[value as FundStageKey] : "a lane";
}

/** A history row in words. */
export function describe(action: FundOpportunityEvent["action"], oldValue: Json, newValue: Json): string {
  switch (action) {
    case "created":
      return `Added to ${stageName(newValue?.stage)}`;
    case "moved": {
      const reason = typeof newValue?.reason === "string" && newValue.reason ? `: ${newValue.reason}` : "";
      return `Moved from ${stageName(oldValue?.stage)} to ${stageName(newValue?.stage)}${newValue?.stage === "rejected" ? reason : ""}`;
    }
    case "approved":
      return "Approved, and the fund opened in Finance";
    case "archived":
      return "Archived";
    case "restored":
      return "Restored";
    case "file_added":
    case "file_removed": {
      const v = (action === "file_added" ? newValue : oldValue) ?? {};
      const label = FILE_KIND_LABEL[(v.kind as FundOpportunityFileKind) ?? "other"] ?? "File";
      return `${action === "file_added" ? "Added" : "Removed"} ${label.toLowerCase()}: ${String(v.name ?? "a file")}`;
    }
    case "edited": {
      const changed = Object.keys(FIELD_LABEL).filter((k) => JSON.stringify(oldValue?.[k] ?? null) !== JSON.stringify(newValue?.[k] ?? null));
      return changed.length ? `Changed the ${changed.map((k) => FIELD_LABEL[k]).join(", ")}` : "Saved without changes";
    }
  }
}

/** Files (not removed) and history, newest first (4 queries). */
async function detailOf(db: Db, c: Context<AppEnv>, id: string): Promise<FundOpportunityDetail> {
  const card = await loadOpportunity(db, c, id);
  if (!card) notFound("That funding call");
  const files = await db
    .select({ a: schema.fundOpportunityFiles, f: schema.files })
    .from(schema.fundOpportunityFiles)
    .innerJoin(schema.files, eq(schema.files.id, schema.fundOpportunityFiles.fileId))
    .where(eq(schema.fundOpportunityFiles.opportunityId, id))
    .orderBy(desc(schema.fundOpportunityFiles.addedAt))
    .all();
  const rows = await db.select().from(schema.fundOpportunityHistory).where(eq(schema.fundOpportunityHistory.opportunityId, id)).orderBy(desc(schema.fundOpportunityHistory.changedAt)).limit(50).all();
  const refs = await loadPersonRefs(db, new URL(c.req.url).origin, [...files.map((x) => x.a.addedBy), ...rows.map((r) => r.changedBy)]);
  return {
    ...card,
    files: files
      .filter((x) => !x.a.removedAt)
      .map(
        ({ a, f }): FundOpportunityFile => ({
          id: a.id,
          kind: a.kind,
          name: f.filename,
          sizeBytes: f.sizeBytes,
          contentType: f.contentType,
          fileId: f.id,
          addedBy: refOrPlaceholder(refs, a.addedBy),
          addedAt: new Date(a.addedAt).toISOString(),
        }),
      ),
    history: rows.map(
      (r): FundOpportunityEvent => ({
        id: r.id,
        action: r.action,
        summary: describe(r.action, r.oldValue as Json, r.newValue as Json),
        actor: refOrPlaceholder(refs, r.changedBy),
        at: new Date(r.changedAt).toISOString(),
      }),
    ),
  };
}

routes.get("/v1/fund-opportunities/:id", async (c) => {
  requireLevel(c, "superadmin", ONLY);
  return c.json(await detailOf(c.var.db, c, c.req.param("id")));
});

routes.post("/v1/fund-opportunities/:id/files", async (c) => {
  const viewer = requireLevel(c, "superadmin", ONLY);
  const db = c.var.db;
  const card = await liveRow(db, c.req.param("id"));
  const { kind, file } = await parseBody(c, addFundOpportunityFileInput);
  const now = Date.now();
  const batch = [];
  let fileId = file.fileId;
  if (fileId) {
    // An upload the viewer made through POST /v1/files/upload-url for this module.
    const row = await db.select({ id: schema.files.id, uploadedBy: schema.files.uploadedBy, ownerModule: schema.files.ownerModule }).from(schema.files).where(eq(schema.files.id, fileId)).get();
    if (!row || row.uploadedBy !== viewer.id || row.ownerModule !== "fund_call") invalid("Attach the file again. That upload was not found.", { file: "not_found" });
  } else {
    // No bytes uploaded (a client without storage): record the file by name, as receipts do.
    fileId = newId("fil", now);
    batch.push(
      db.insert(schema.files).values({ id: fileId, r2Key: `fund_call/${fileId}`, filename: file.name, contentType: file.contentType || "application/octet-stream", sizeBytes: file.sizeBytes, ownerModule: "fund_call", uploadedBy: viewer.id, createdAt: now }),
    );
  }
  batch.push(
    db.insert(schema.fundOpportunityFiles).values({ id: newId("fof", now), opportunityId: card.id, fileId, kind, addedBy: viewer.id, addedAt: now }),
    history(db, viewer, card.id, "file_added", null, { kind, name: file.name }, now),
  );
  await db.batch(batch as [(typeof batch)[number], ...typeof batch]);
  return c.json(await detailOf(db, c, card.id));
});

async function attachment(db: Db, cardId: string, id: string) {
  const row = await db
    .select({ a: schema.fundOpportunityFiles, name: schema.files.filename })
    .from(schema.fundOpportunityFiles)
    .innerJoin(schema.files, eq(schema.files.id, schema.fundOpportunityFiles.fileId))
    .where(and(eq(schema.fundOpportunityFiles.id, id), eq(schema.fundOpportunityFiles.opportunityId, cardId)))
    .get();
  return row ?? notFound("That file");
}

routes.delete("/v1/fund-opportunities/:id/files/:fileId", async (c) => {
  const viewer = requireLevel(c, "superadmin", ONLY);
  const db = c.var.db;
  const card = await liveRow(db, c.req.param("id"));
  const { a, name } = await attachment(db, card.id, c.req.param("fileId"));
  if (!a.removedAt) {
    const now = Date.now();
    await db.batch([
      db.update(schema.fundOpportunityFiles).set({ removedAt: now, removedBy: viewer.id }).where(eq(schema.fundOpportunityFiles.id, a.id)),
      history(db, viewer, card.id, "file_removed", { kind: a.kind, name }, null, now),
    ]);
  }
  return c.json(await detailOf(db, c, card.id));
});

routes.post("/v1/fund-opportunities/:id/files/:fileId/restore", async (c) => {
  const viewer = requireLevel(c, "superadmin", ONLY);
  const db = c.var.db;
  const card = await liveRow(db, c.req.param("id"));
  const { a, name } = await attachment(db, card.id, c.req.param("fileId"));
  if (a.removedAt) {
    const now = Date.now();
    await db.batch([
      db.update(schema.fundOpportunityFiles).set({ removedAt: null, removedBy: null }).where(eq(schema.fundOpportunityFiles.id, a.id)),
      history(db, viewer, card.id, "file_added", null, { kind: a.kind, name }, now),
    ]);
  }
  return c.json(await detailOf(db, c, card.id));
});
