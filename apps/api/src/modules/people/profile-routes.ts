import { schema } from "@big-brain/db";
import { dhakaDayKey } from "@big-brain/shared";
import type {
  OpenableProfiles,
  PersonDocuments,
  PersonLeave,
  PersonLogBook,
  PersonMeetings,
  PersonMoney,
  PersonProfile,
  PersonWork,
  ProfileProjectCards,
  ProfileTab,
} from "@big-brain/types";
import { personProfileEditBody } from "@big-brain/validation";
import { and, eq, isNull } from "drizzle-orm";
import type { BatchItem } from "drizzle-orm/batch";
import { Hono, type Context } from "hono";
import type { AppEnv } from "../../env";
import { conflict, forbidden } from "../../common/errors";
import { kickDispatcher, outboxEmail } from "../../common/notify";
import { getFile, FILE_LIMITS } from "../../common/files";
import { apiOrigin } from "../../common/people";
import { isSuperadmin } from "../../common/permissions";
import { requireLevel, requireViewer, type Viewer } from "../../common/session";
import { myDocuments } from "../documents/service";
import { personMoney } from "../finance/service";
import { fundCallsOfPerson } from "../fund-tracker/service";
import { onLeaveUntil, personLeave } from "../leave/person";
import { weekSummaries, writesLogBook } from "../logbook/service";
import { meetingsOfPerson } from "../meetings/service";
import { openCardsOfPerson, projectsOfPerson } from "../projects/service";
import { openableIds, requireProfileAccess, tabsFor } from "./access";
import { profileFields } from "./profile-fields";
import { scheduledOf } from "./offboard-read";
import { auditPerson, bad, findPerson, loadAccount, parseFieldBody, type AccountRow } from "./service";

// The person hub (docs/01-product/connected-plan.md, 1.1): an Overview and one endpoint per tab. Each checks
// the profile access rule first (not_found), then the tab's own audience (forbidden).

export const routes = new Hono<AppEnv>();

const DENIED: Record<ProfileTab, string> = {
  work: "You cannot open this person's work.",
  meetings: "Only Admins, Superadmins and the person can see their meetings.",
  logbook: "Only Admins, Superadmins and the person can see their Log Book.",
  leave: "Only Superadmins and the person can see their leave.",
  money: "Only Superadmins and the person can see their expense requests and account.",
  documents: "Only Superadmins and the person can see their documents.",
  account: "Only Admins and Superadmins can see account details.",
  activity: "You cannot open this person's activity.",
};

/** The person, once the viewer may open the profile and the tab. */
async function tabContext(c: Context<AppEnv>, tab: ProfileTab): Promise<{ viewer: Viewer; row: AccountRow; self: boolean }> {
  const viewer = requireViewer(c);
  const row = await requireProfileAccess(c.var.db, apiOrigin(c), viewer, c.req.param("id") ?? "");
  if (!tabsFor(viewer, row.user.id).includes(tab)) forbidden(DENIED[tab]);
  return { viewer, row, self: viewer.id === row.user.id };
}

routes.get("/v1/people/openable", async (c) => {
  const viewer = requireViewer(c);
  return c.json<OpenableProfiles>({ ids: await openableIds(c.var.db, viewer) });
});

routes.get("/v1/people/:id/profile", async (c) => {
  const viewer = requireViewer(c);
  const db = c.var.db;
  const row = await requireProfileAccess(db, apiOrigin(c), viewer, c.req.param("id"));
  const self = viewer.id === row.user.id;
  const sharedOnly = !self && viewer.level === "member";
  const [projects, until, scheduled] = await Promise.all([
    projectsOfPerson(db, row.user.id, sharedOnly ? { sharedWith: viewer.id } : {}),
    onLeaveUntil(db, row.user.id),
    isSuperadmin(viewer) ? scheduledOf(db, apiOrigin(c), row.user) : Promise.resolve(null),
  ]);
  return c.json<PersonProfile>({
    person: row.person,
    isSelf: self,
    onLeaveUntil: until,
    projectCount: projects.filter((p) => p.status === "active").length,
    tabs: tabsFor(viewer, row.user.id),
    scheduledDeactivation: scheduled,
  });
});

routes.get("/v1/people/:id/work", async (c) => {
  const { viewer, row, self } = await tabContext(c, "work");
  const db = c.var.db;
  // Admins and the person see every project; a project Lead sees only the ones they share.
  const sharedOnly = !self && viewer.level === "member";
  const projects = await projectsOfPerson(db, row.user.id, sharedOnly ? { sharedWith: viewer.id } : {});
  const active = projects.filter((p) => p.status === "active");
  const [cards, fundCalls] = await Promise.all([openCardsOfPerson(db, row.user.id, active.map((p) => p.projectId)), isSuperadmin(viewer) ? fundCallsOfPerson(db, row.user.id) : Promise.resolve(null)]);
  const today = dhakaDayKey(Date.now());
  const rank = (dueOn: string | null) => (dueOn === null ? 2 : dueOn < today ? 0 : 1);
  const cardsByProject: ProfileProjectCards[] = active
    .map((p) => ({
      project: { id: p.projectId, name: p.name, key: p.key },
      cards: cards
        .filter((card) => card.projectId === p.projectId)
        .map((card) => ({ id: card.id, reference: card.reference, title: card.title, dueOn: card.dueOn, overdue: card.dueOn !== null && card.dueOn < today, laneName: card.laneName }))
        .sort((a, b) => rank(a.dueOn) - rank(b.dueOn) || (a.dueOn ?? "").localeCompare(b.dueOn ?? "") || a.reference.localeCompare(b.reference)),
    }))
    .filter((g) => g.cards.length > 0)
    // Projects with overdue work first.
    .sort((a, b) => Number(b.cards.some((x) => x.overdue)) - Number(a.cards.some((x) => x.overdue)) || a.project.name.localeCompare(b.project.name));
  return c.json<PersonWork>({
    sharedOnly,
    projects: projects.map((p) => ({ id: p.projectId, name: p.name, key: p.key, status: p.status, role: p.role, openCards: cards.filter((card) => card.projectId === p.projectId).length })),
    cardsByProject,
    fundCalls,
  });
});

routes.get("/v1/people/:id/meetings", async (c) => {
  const { viewer, row } = await tabContext(c, "meetings");
  return c.json<PersonMeetings>(await meetingsOfPerson(c, viewer, row.user.id, Date.now()));
});

routes.get("/v1/people/:id/logbook", async (c) => {
  const { row } = await tabContext(c, "logbook");
  const exempt = !writesLogBook(row.person);
  return c.json<PersonLogBook>({ exempt, weeks: exempt ? [] : await weekSummaries(c.var.db, row.person, 10, Date.now()) });
});

routes.get("/v1/people/:id/leave", async (c) => {
  const { viewer, row } = await tabContext(c, "leave");
  return c.json<PersonLeave>(await personLeave(c, c.var.db, viewer, row.user.id));
});

routes.get("/v1/people/:id/money", async (c) => {
  const { row } = await tabContext(c, "money");
  return c.json<PersonMoney>(await personMoney(c, c.var.db, row.user.id));
});

routes.get("/v1/people/:id/documents", async (c) => {
  const { row } = await tabContext(c, "documents");
  // Opening a document is audited by the documents module (document.viewed), as today.
  return c.json<PersonDocuments>(await myDocuments(c.var.db, apiOrigin(c), row.user.id));
});

// ----- Superadmin edit profile -----

const PHOTO_TYPES = ["image/png", "image/jpeg", "image/webp"];

routes.patch("/v1/users/:id/profile", async (c) => {
  const viewer = requireLevel(c, "superadmin", "Only Superadmins can edit someone else's profile.");
  const db = c.var.db;
  const input = await parseFieldBody(c, personProfileEditBody);
  const target = await findPerson(db, apiOrigin(c), c.req.param("id"));
  const set = profileFields(input, "their");
  const changed: string[] = [];
  if (set.name !== undefined && set.name !== target.user.name) changed.push(`name (${target.user.name} to ${set.name})`);
  else delete set.name;
  if (set.title !== undefined && (set.title ?? null) !== target.user.title) changed.push("title");
  else delete set.title;
  if (set.phone !== undefined && (set.phone ?? null) !== target.user.phone) changed.push("phone");
  else delete set.phone;
  if (input.avatarFileId !== undefined && input.avatarFileId !== target.user.avatarFileId) {
    if (input.avatarFileId === null) set.avatarFileId = null;
    else {
      const file = await getFile(db, input.avatarFileId);
      // The photo must be a finished upload made by this Superadmin, so nobody can point at someone else's file.
      if (!file || file.uploadedBy !== viewer.id || file.ownerModule !== "avatar" || !file.confirmedAt) bad("avatar", "The photo did not upload. Try again.");
      if (!PHOTO_TYPES.includes(file.contentType)) bad("avatar", "Choose a PNG, JPG or WebP photo.");
      if (file.sizeBytes > (FILE_LIMITS.avatar ?? 2 * 1024 * 1024)) bad("avatar", "Choose a photo under 2 MB.");
      set.avatarFileId = file.id;
    }
    changed.push(input.avatarFileId === null ? "photo removed" : "photo");
  }
  // The sign-in email: its own audit line and notices, as for a Superadmin changing their own (PATCH /v1/me/email).
  const oldEmail = target.user.email;
  const email = input.email !== undefined && input.email !== oldEmail.toLowerCase() ? input.email : undefined;
  if (email) {
    const taken = await db.select({ id: schema.users.id }).from(schema.users).where(eq(schema.users.email, email)).get();
    if (taken && taken.id !== target.user.id) conflict("Another account already uses that email address.", { field: "email" });
  }
  if (changed.length > 0 || email) {
    const now = Date.now();
    const items: BatchItem<"sqlite">[] = [];
    if (changed.length > 0) items.push(auditPerson(db, c, viewer, "person.profile_edited", target.user, `Changed ${changed.join(", ")}`));
    if (email) {
      items.push(
        // An open invite keeps working (it is a link, not an address), and a resend goes to the new address.
        db
          .update(schema.invites)
          .set({ email })
          .where(and(eq(schema.invites.userId, target.user.id), isNull(schema.invites.acceptedAt), isNull(schema.invites.revokedAt))),
        auditPerson(db, c, viewer, "person.email_changed", target.user, `Email changed from ${oldEmail} to ${email}`),
      );
      // Someone with an account hears about it at both addresses; an invited person has not signed in yet.
      if (target.user.status !== "invited") {
        const who = target.user.id === viewer.id ? "You" : "A Superadmin";
        items.push(
          outboxEmail(
            db,
            oldEmail,
            "Your Big-Matrix Ops sign-in email changed",
            `Hi ${target.user.name},\n\n${who} changed the sign-in email for your Big-Matrix Ops account from ${oldEmail} to ${email}. Sign in with the new address from now on. If you did not expect this, tell a Superadmin now.\n`,
            now,
          ),
          outboxEmail(
            db,
            email,
            "This is now your Big-Matrix Ops sign-in email",
            `Hi ${target.user.name},\n\nYour Big-Matrix Ops account now signs in with ${email} (it was ${oldEmail}). Your password stays the same.\n`,
            now,
          ),
        );
      }
    }
    await db.batch([db.update(schema.users).set({ ...set, ...(email ? { email } : {}), updatedAt: now }).where(eq(schema.users.id, target.user.id)), ...items]);
    if (email) kickDispatcher(c.env, c.executionCtx);
  }
  return c.json(await loadAccount(db, apiOrigin(c), target.user.id));
});
