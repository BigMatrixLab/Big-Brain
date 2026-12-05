import {
  addLibraryVersionBody,
  createLibraryCategoryBody,
  createLibraryDocumentBody,
  libraryListQuery,
  updateLibraryCategoryBody,
  updateLibraryDocumentBody,
} from "@big-brain/validation";
import { and, eq } from "drizzle-orm";
import { schema } from "@big-brain/db";
import { Hono, type Context } from "hono";
import type { Viewer } from "../../common/session";
import { notFound } from "../../common/errors";
import { downloadUrl } from "../../common/files";
import { apiOrigin } from "../../common/people";
import { isAdmin } from "../../common/permissions";
import { requireLevel, requireViewer } from "../../common/session";
import { parseBody, parseQuery } from "../../common/validate";
import type { AppEnv } from "../../env";
import "./library-access";
import { canSee, libraryAccess, memberProjectIds } from "./library-access";
import { createCategory, listCategories, updateCategory } from "./library-categories";
import { addLibraryVersion, auditConfidentialView, createLibraryDocument, setLibraryArchived, updateLibraryDocument } from "./library-mutations";
import { findLibraryRow, libraryDetail, listLibrary, requireLibraryRow, type LibraryRow } from "./library-service";

// Routes for the Document Hub library (docs/07-api/README.md, "Library"). Fixed paths come before /:id.
export const routes = new Hono<AppEnv>();

const ADMIN_ONLY = "Only Admins and Superadmins can change the library.";

/** The row if the viewer may see it, otherwise 404 (never 403, so Members cannot probe ids). */
async function visibleRow(c: Context<AppEnv>, viewer: Viewer, id: string): Promise<LibraryRow> {
  const row = await findLibraryRow(c.var.db, id);
  if (!row) notFound("That document");
  if (!isAdmin(viewer) && !canSee(viewer, row, await memberProjectIds(c.var.db, viewer.id))) notFound("That document");
  return row;
}

routes.get("/v1/library/access", async (c) => {
  const viewer = requireViewer(c);
  return c.json(await libraryAccess(c.var.db, viewer));
});

routes.get("/v1/library/categories", async (c) => {
  requireViewer(c);
  return c.json(await listCategories(c.var.db));
});

routes.post("/v1/library/categories", async (c) => {
  const viewer = requireLevel(c, "admin", ADMIN_ONLY);
  const { name } = await parseBody(c, createLibraryCategoryBody);
  return c.json(await createCategory(c.var.db, viewer.id, name), 201);
});

routes.patch("/v1/library/categories/:id", async (c) => {
  requireLevel(c, "admin", ADMIN_ONLY);
  const input = await parseBody(c, updateLibraryCategoryBody);
  return c.json(await updateCategory(c.var.db, c.req.param("id"), input));
});

routes.get("/v1/library", async (c) => {
  const viewer = requireViewer(c);
  const query = parseQuery(c, libraryListQuery);
  return c.json(await listLibrary(c.var.db, apiOrigin(c), { id: viewer.id, admin: isAdmin(viewer) }, query));
});

routes.post("/v1/library", async (c) => {
  const viewer = requireLevel(c, "admin", ADMIN_ONLY);
  const input = await parseBody(c, createLibraryDocumentBody);
  const id = await createLibraryDocument(c.var.db, viewer, input);
  return c.json(await libraryDetail(c.var.db, apiOrigin(c), await requireLibraryRow(c.var.db, id)), 201);
});

routes.get("/v1/library/:id", async (c) => {
  const viewer = requireViewer(c);
  return c.json(await libraryDetail(c.var.db, apiOrigin(c), await visibleRow(c, viewer, c.req.param("id"))));
});

routes.patch("/v1/library/:id", async (c) => {
  const viewer = requireLevel(c, "admin", ADMIN_ONLY);
  const row = await requireLibraryRow(c.var.db, c.req.param("id"));
  await updateLibraryDocument(c.var.db, viewer, row, await parseBody(c, updateLibraryDocumentBody));
  return c.json(await libraryDetail(c.var.db, apiOrigin(c), await requireLibraryRow(c.var.db, row.id)));
});

routes.post("/v1/library/:id/versions", async (c) => {
  const viewer = requireLevel(c, "admin", ADMIN_ONLY);
  const row = await requireLibraryRow(c.var.db, c.req.param("id"));
  await addLibraryVersion(c.var.db, viewer, row, await parseBody(c, addLibraryVersionBody));
  return c.json(await libraryDetail(c.var.db, apiOrigin(c), await requireLibraryRow(c.var.db, row.id)), 201);
});

for (const action of ["archive", "restore"] as const) {
  routes.post(`/v1/library/:id/${action}`, async (c) => {
    const viewer = requireLevel(c, "admin", ADMIN_ONLY);
    const row = await requireLibraryRow(c.var.db, c.req.param("id"));
    await setLibraryArchived(c, viewer, row, action === "archive");
    return c.json(await libraryDetail(c.var.db, apiOrigin(c), await requireLibraryRow(c.var.db, row.id)));
  });
}

/** Short-lived link to one version's file. Opening a confidential document's file is audited. */
routes.get("/v1/library/:id/versions/:versionId/url", async (c) => {
  const viewer = requireViewer(c);
  const row = await visibleRow(c, viewer, c.req.param("id"));
  const version = await c.var.db
    .select()
    .from(schema.libraryDocumentFiles)
    .where(and(eq(schema.libraryDocumentFiles.id, c.req.param("versionId")), eq(schema.libraryDocumentFiles.documentId, row.id)))
    .get();
  if (!version) notFound("That version");
  if (row.confidential) await auditConfidentialView(c, viewer, row, version.version);
  return c.json(await downloadUrl(c, version.fileId));
});
