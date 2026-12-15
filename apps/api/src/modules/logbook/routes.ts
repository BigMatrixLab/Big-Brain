import { schema } from "@big-brain/db";
import { logBookGridQuerySchema, logBookRemindSchema, logBookSaveSchema, logBookWeeksQuerySchema } from "@big-brain/validation";
import { suggestionText, type LogWeek } from "@big-brain/shared";
import type { LogBookRemindResult, LogBookSuggestion } from "@big-brain/types";
import { and, eq } from "drizzle-orm";
import { Hono } from "hono";
import type { Context } from "hono";
import { invalid } from "../../common/errors";
import { assertLevel } from "../../common/permissions";
import { kickDispatcher, notifyItems } from "../../common/notify";
import { requireViewer, type Viewer } from "../../common/session";
import { parseBody, parseQuery } from "../../common/validate";
import type { AppEnv } from "../../env";
import { cardsForLogBook } from "../projects/service";
import {
  entryVersions,
  isBeforeStart,
  loadSubject,
  logBookGrid,
  missingWeeksFor,
  peopleWithMissingWeeks,
  resolveWeek,
  toEntry,
  weekExcused,
  weekSummaries,
  writesLogBook,
} from "./service";
import { saveWeek, writableWeek } from "./write";

// Routes for the logbook module (docs/07-api/README.md). Paths start with /v1 or /auth; mounted under /api.
export const routes = new Hono<AppEnv>();

const DAY_MS = 86_400_000;

/** Whose log: the signed-in person's, or (Admins and Superadmins) anyone's. */
function targetPerson(c: Context<AppEnv>, viewer: Viewer, personId: string | undefined): string {
  if (!personId || personId === viewer.id) return viewer.id;
  assertLevel(viewer, "admin", "You can only read your own Log Book.");
  return personId;
}

/** The person and week a read is about, checked (4 queries at most). */
async function readContext(c: Context<AppEnv>, viewer: Viewer, personId: string | undefined, weekId: string | undefined) {
  const nowMs = Date.now();
  const person = await loadSubject(c, c.var.db, targetPerson(c, viewer, personId));
  const week = resolveWeek(weekId, nowMs);
  if (writesLogBook(person) && isBeforeStart(person, week, nowMs)) {
    invalid("This week is before the Log Book started for this person.", { weekId });
  }
  const entry = await c.var.db
    .select()
    .from(schema.logbookEntries)
    .where(and(eq(schema.logbookEntries.userId, person.id), eq(schema.logbookEntries.weekStartOn, week.id)))
    .get();
  return { nowMs, person, week, entry };
}

async function weekResponse(c: Context<AppEnv>, personId: string | undefined, weekId: string | undefined) {
  const viewer = requireViewer(c);
  const { nowMs, person, week, entry } = await readContext(c, viewer, personId, weekId);
  return c.json(toEntry(viewer.id, person, week, entry, nowMs, await weekExcused(c.var.db, person.id, week.id)));
}

async function weeksResponse(c: Context<AppEnv>, personId: string | undefined) {
  const viewer = requireViewer(c);
  const { count } = parseQuery(c, logBookWeeksQuerySchema);
  const person = await loadSubject(c, c.var.db, targetPerson(c, viewer, personId));
  return c.json(await weekSummaries(c.var.db, person, count, Date.now()));
}

async function historyResponse(c: Context<AppEnv>, personId: string | undefined, weekId: string) {
  const viewer = requireViewer(c);
  const { week, entry } = await readContext(c, viewer, personId, weekId);
  return c.json(await entryVersions(c, c.var.db, entry, week));
}

// ---------- Me ----------

routes.get("/v1/me/logbook", (c) => weeksResponse(c, undefined));

routes.get("/v1/me/logbook/missing", async (c) => {
  const viewer = requireViewer(c);
  return c.json(await missingWeeksFor(c.var.db, viewer.id, Date.now()));
});

routes.get("/v1/me/logbook/:week", (c) => weekResponse(c, undefined, c.req.param("week")));

routes.put("/v1/me/logbook/:week", async (c) => {
  const viewer = requireViewer(c);
  const body = await parseBody(c, logBookSaveSchema);
  return c.json(await saveWeek(c, c.var.db, viewer, c.req.param("week"), body, Date.now()));
});

routes.get("/v1/me/logbook/:week/suggestions", async (c) => {
  const viewer = requireViewer(c);
  const { week } = await writableWeek(c, c.var.db, viewer, c.req.param("week"), Date.now());
  return c.json(await suggestions(c, viewer.id, week));
});

routes.get("/v1/me/logbook/:week/history", (c) => historyResponse(c, undefined, c.req.param("week")));

async function suggestions(c: Context<AppEnv>, userId: string, week: LogWeek): Promise<LogBookSuggestion[]> {
  const from = week.start.getTime();
  const cards = await cardsForLogBook(c.var.db, userId, from, from + 7 * DAY_MS - 1, true);
  // Approved work first, then what waits for review, then what is under way.
  const order = { done: 0, review: 1, progress: 2, todo: 3 } as const;
  return cards
    .sort((a, b) => order[a.stage] - order[b.stage])
    .slice(0, 20)
    .map((card) => ({ cardId: card.reference, projectName: card.projectName, status: card.stage, text: suggestionText(card) }));
}

// ---------- Another person (Admins and Superadmins, or yourself) ----------

routes.get("/v1/users/:id/logbook", (c) => weeksResponse(c, c.req.param("id")));
routes.get("/v1/users/:id/logbook/:week", (c) => weekResponse(c, c.req.param("id"), c.req.param("week")));
routes.get("/v1/users/:id/logbook/:week/history", (c) => historyResponse(c, c.req.param("id"), c.req.param("week")));

// ---------- Admin grid and reminders ----------

routes.get("/v1/logbook/grid", async (c) => {
  const viewer = requireViewer(c);
  assertLevel(viewer, "admin", "Only Admins and Superadmins can see everyone's Log Book.");
  const { entity, weeks } = parseQuery(c, logBookGridQuerySchema);
  return c.json(await logBookGrid(c.var.db, weeks as 6 | 10, entity));
});

routes.post("/v1/logbook/reminders", async (c) => {
  const viewer = requireViewer(c);
  assertLevel(viewer, "superadmin", "Only Superadmins can send Log Book reminders.");
  const { entity } = await parseBody(c, logBookRemindSchema);
  const nowMs = Date.now();
  const due = await peopleWithMissingWeeks(c.var.db, entity, nowMs);
  if (due.length === 0) return c.json({ sent: 0 } satisfies LogBookRemindResult);
  const items = await notifyItems(c.var.db, c.env, {
    recipientIds: due.map((d) => d.person.id),
    kind: "logbook_missing",
    title: "Your Log Book has weeks still missing",
    body: "Open your Log Book and fill in the weeks that are missing.",
    link: "/logbook/",
    actorId: viewer.id,
    skipActor: false,
    email: {
      subject: "Your Big-Matrix Ops Log Book has weeks still missing",
      text: "Some of your Log Book weeks are still missing. Open Big-Matrix Ops, go to Log Book, and fill them in.",
    },
  });
  if (items.length > 0) {
    const [first, ...rest] = items;
    await c.var.db.batch([first as (typeof items)[number], ...rest]);
    kickDispatcher(c.env, c.executionCtx);
  }
  return c.json({ sent: due.length } satisfies LogBookRemindResult);
});

