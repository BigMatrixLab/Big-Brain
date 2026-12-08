import { explorerFolderBody, explorerFolderPatch, explorerPlaceBody, explorerQuery, explorerSharesBody } from "@big-brain/validation";
import { Hono } from "hono";
import { apiOrigin } from "../../common/people";
import { requireViewer } from "../../common/session";
import { parseBody, parseQuery } from "../../common/validate";
import type { AppEnv } from "../../env";
import { createFolder, deleteFolder, loadExplorer, loadShares, placeItems, setShares, sharedWithMe, updateFolder } from "./explorer";

// The Documents explorer: personal folders over the documents a person can see, and read-only sharing of them.
// Everyone signed in has one; Members file their own letters and files, Admins everything the Hub shows.
export const explorerRoutes = new Hono<AppEnv>();

/** One folder level of an explorer (yours, or one shared with you), plus the folder tree. */
explorerRoutes.get("/v1/explorer", async (c) => {
  const viewer = requireViewer(c);
  const query = parseQuery(c, explorerQuery);
  return c.json(await loadExplorer(c, apiOrigin(c), viewer, query.owner, query.folder));
});

/** People who shared their explorer with you. */
explorerRoutes.get("/v1/explorer/shared-with-me", async (c) => {
  const viewer = requireViewer(c);
  return c.json(await sharedWithMe(c.var.db, apiOrigin(c), viewer));
});

/** Who you share with, and who you could add. */
explorerRoutes.get("/v1/explorer/shares", async (c) => {
  const viewer = requireViewer(c);
  return c.json(await loadShares(c.var.db, apiOrigin(c), viewer));
});

/** Sets everyone you share with. Only people at your level or above. */
explorerRoutes.put("/v1/explorer/shares", async (c) => {
  const viewer = requireViewer(c);
  const { userIds } = await parseBody(c, explorerSharesBody);
  return c.json(await setShares(c, apiOrigin(c), viewer, userIds));
});

explorerRoutes.post("/v1/explorer/folders", async (c) => {
  const viewer = requireViewer(c);
  return c.json(await createFolder(c.var.db, viewer, await parseBody(c, explorerFolderBody)), 201);
});

explorerRoutes.patch("/v1/explorer/folders/:id", async (c) => {
  const viewer = requireViewer(c);
  return c.json(await updateFolder(c.var.db, viewer, c.req.param("id"), await parseBody(c, explorerFolderPatch)));
});

/** Deletes a folder and the folders inside it. Documents are never deleted: they go back to the top level. */
explorerRoutes.delete("/v1/explorer/folders/:id", async (c) => {
  const viewer = requireViewer(c);
  return c.json(await deleteFolder(c.var.db, viewer, c.req.param("id")));
});

/** Moves documents into a folder, or to the top level. */
explorerRoutes.post("/v1/explorer/place", async (c) => {
  const viewer = requireViewer(c);
  return c.json(await placeItems(c.var.db, apiOrigin(c), viewer, await parseBody(c, explorerPlaceBody)));
});
