import {
  meetingActionItemCardSchema,
  meetingActionItemInputSchema,
  meetingActionItemPatchSchema,
  meetingAttendanceSchema,
  meetingBusySchema,
  meetingCancelSchema,
  meetingInputSchema,
  meetingListQuerySchema,
  meetingNotesSchema,
  meetingPosterSchema,
  meetingPatchSchema,
  meetingScopeQuerySchema,
} from "@big-brain/validation";
import { Hono } from "hono";
import { fromZod } from "../../common/errors";
import { requireViewer } from "../../common/session";
import { parseBody, parseQuery } from "../../common/validate";
import type { AppEnv } from "../../env";
import { makeCardFromItem, makeCardsFromAllItems } from "./cards";
import { addActionItem, removeActionItem, restoreActionItem, saveNotes, setAttendance, updateActionItem } from "./details";
import { getPoster, removePoster, savePoster } from "./poster";
import { busyCheck, getMeeting, listMeetings, planningOptions } from "./service";
import { cancelMeeting, createMeeting, updateMeeting } from "./write";

// Routes for the meetings module (docs/07-api/README.md). Paths start with /v1 or /auth; mounted under /api.
export const routes = new Hono<AppEnv>();

routes.get("/v1/me/meetings", async (c) => {
  const viewer = requireViewer(c);
  return c.json(await listMeetings(c, viewer, parseQuery(c, meetingListQuerySchema), undefined, Date.now()));
});

// Registered before /v1/meetings/:id so "options" is never read as an id.
routes.get("/v1/me/meetings/options", async (c) => c.json(await planningOptions(c, requireViewer(c))));

routes.get("/v1/projects/:id/meetings", async (c) => {
  const viewer = requireViewer(c);
  return c.json(await listMeetings(c, viewer, parseQuery(c, meetingListQuerySchema), c.req.param("id"), Date.now()));
});

routes.post("/v1/projects/:id/meetings", async (c) => {
  const viewer = requireViewer(c);
  return c.json(await createMeeting(c, viewer, c.req.param("id"), await parseBody(c, meetingInputSchema), Date.now()));
});

routes.post("/v1/meetings", async (c) => {
  const viewer = requireViewer(c);
  return c.json(await createMeeting(c, viewer, undefined, await parseBody(c, meetingInputSchema), Date.now()));
});

routes.post("/v1/meetings/busy", async (c) => {
  const viewer = requireViewer(c);
  return c.json(await busyCheck(c, viewer, await parseBody(c, meetingBusySchema)));
});

routes.get("/v1/meetings/:id", async (c) => c.json(await getMeeting(c, requireViewer(c), c.req.param("id"), Date.now())));

routes.patch("/v1/meetings/:id", async (c) => {
  const viewer = requireViewer(c);
  const { scope } = parseQuery(c, meetingScopeQuerySchema);
  return c.json(await updateMeeting(c, viewer, c.req.param("id"), await parseBody(c, meetingPatchSchema), scope ?? "this", Date.now()));
});

routes.post("/v1/meetings/:id/cancel", async (c) => {
  const viewer = requireViewer(c);
  const body = await parseBody(c, meetingCancelSchema);
  return c.json(await cancelMeeting(c, viewer, c.req.param("id"), body.reason, body.scope ?? "this", Date.now()));
});

routes.put("/v1/meetings/:id/notes", async (c) => {
  const viewer = requireViewer(c);
  const { text } = await parseBody(c, meetingNotesSchema);
  return c.json(await saveNotes(c, viewer, c.req.param("id"), text, Date.now()));
});

routes.get("/v1/meetings/:id/poster", async (c) => c.json(await getPoster(c, requireViewer(c), c.req.param("id"), Date.now())));

routes.put("/v1/meetings/:id/poster", async (c) => {
  const viewer = requireViewer(c);
  const { html } = await parseBody(c, meetingPosterSchema);
  return c.json(await savePoster(c, viewer, c.req.param("id"), html, Date.now()));
});

routes.delete("/v1/meetings/:id/poster", async (c) => {
  await removePoster(c, requireViewer(c), c.req.param("id"), Date.now());
  return c.body(null, 204);
});

routes.post("/v1/meetings/:id/action-items", async (c) => {
  const viewer = requireViewer(c);
  return c.json(await addActionItem(c, viewer, c.req.param("id"), await parseBody(c, meetingActionItemInputSchema), Date.now()));
});

routes.patch("/v1/meetings/:id/action-items/:itemId", async (c) => {
  const viewer = requireViewer(c);
  return c.json(await updateActionItem(c, viewer, c.req.param("id"), c.req.param("itemId"), await parseBody(c, meetingActionItemPatchSchema), Date.now()));
});

routes.delete("/v1/meetings/:id/action-items/:itemId", async (c) => {
  const viewer = requireViewer(c);
  await removeActionItem(c, viewer, c.req.param("id"), c.req.param("itemId"), Date.now());
  return c.body(null, 204);
});

routes.post("/v1/meetings/:id/action-items/:itemId/restore", async (c) => {
  const viewer = requireViewer(c);
  return c.json(await restoreActionItem(c, viewer, c.req.param("id"), c.req.param("itemId"), Date.now()));
});

// Action items to cards. "cards" is a fixed segment, so it never reads as an item id.
routes.post("/v1/meetings/:id/action-items/cards", async (c) => {
  const viewer = requireViewer(c);
  return c.json(await makeCardsFromAllItems(c, viewer, c.req.param("id"), Date.now()), 201);
});

routes.post("/v1/meetings/:id/action-items/:itemId/card", async (c) => {
  const viewer = requireViewer(c);
  // The body is optional: no body means the board's first lane.
  const parsed = meetingActionItemCardSchema.safeParse(await c.req.json().catch(() => ({})));
  if (!parsed.success) throw fromZod(parsed.error);
  return c.json(await makeCardFromItem(c, viewer, c.req.param("id"), c.req.param("itemId"), parsed.data.listId, Date.now()), 201);
});

routes.put("/v1/meetings/:id/attendance", async (c) => {
  const viewer = requireViewer(c);
  const { attendedIds } = await parseBody(c, meetingAttendanceSchema);
  return c.json(await setAttendance(c, viewer, c.req.param("id"), attendedIds, Date.now()));
});
