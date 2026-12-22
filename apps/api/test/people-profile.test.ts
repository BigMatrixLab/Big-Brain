import { schema } from "@big-brain/db";
import type {
  OpenableProfiles,
  PersonAccount,
  PersonDocuments,
  PersonLeave,
  PersonLogBook,
  PersonMeetings,
  PersonMoney,
  PersonProfile,
  PersonWork,
} from "@big-brain/types";
import { and, eq } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { seeds } from "../src/seed/index";
import { call, db, json, seedModule } from "./helpers";

// The person hub (docs/01-product/connected-plan.md, 1.1): who may open a profile, each tab's audience,
// Superadmin profile edits and the role-change notice. Target person is Nadia (Monsoon and Bangla NLP).
//   Superadmin usr_tanvir, Admin usr_rafi, Member Leads usr_ayesha (Monsoon) and usr_tahmina (Bangla NLP),
//   Member usr_karim (leads only the archived Website project), plain Member usr_misbah.

const TANVIR = "usr_tanvir";
const RAFI = "usr_rafi";
const AYESHA = "usr_ayesha";
const KARIM = "usr_karim";
const MISBAH = "usr_misbah";
const NADIA = "usr_nadia";

const TABS = ["work", "meetings", "logbook", "leave", "money", "documents"] as const;
const status = async (as: string, path: string) => (await call("GET", path, { as })).status;
const audits = (action: string) => db().select().from(schema.auditLog).where(eq(schema.auditLog.action, action as never)).all();
const notices = (userId: string, kind: string) => db().select().from(schema.notifications).where(and(eq(schema.notifications.userId, userId), eq(schema.notifications.kind, kind as never))).all();

beforeAll(async () => {
  for (const [, seed] of seeds) await seedModule(seed);
});

describe("profile access rule", () => {
  it("needs a session", async () => {
    expect((await call("GET", `/api/v1/people/${NADIA}/profile`)).status).toBe(401);
    expect((await call("GET", "/api/v1/people/openable")).status).toBe(401);
  });

  it("opens for Superadmins, Admins, the person and a Lead of a project they share", async () => {
    for (const as of [TANVIR, RAFI, NADIA, AYESHA]) {
      expect(await status(as, `/api/v1/people/${NADIA}/profile`), as).toBe(200);
      expect(await status(as, `/api/v1/people/${NADIA}/work`), as).toBe(200);
    }
  });

  it("is not_found for a Lead of another project and for a plain Member, on the profile and every tab", async () => {
    for (const as of [KARIM, MISBAH]) {
      for (const tab of ["profile", ...TABS]) expect(await status(as, `/api/v1/people/${NADIA}/${tab}`), `${as} ${tab}`).toBe(404);
    }
    // A person who does not exist looks the same to everyone.
    expect(await status(TANVIR, "/api/v1/people/usr_missing/profile")).toBe(404);
  });

  it("lists who each viewer can open", async () => {
    const ids = async (as: string) => (await json<OpenableProfiles>("GET", "/api/v1/people/openable", { as })).ids;
    expect(await ids(MISBAH)).toEqual([MISBAH]);
    const lead = await ids(AYESHA);
    expect(lead).toEqual(expect.arrayContaining([AYESHA, NADIA, "usr_tahmina", RAFI]));
    expect(lead).not.toContain(MISBAH);
    for (const as of [RAFI, TANVIR]) {
      const all = await ids(as);
      expect(all).toEqual(expect.arrayContaining([MISBAH, NADIA, "usr_jamal"]));
    }
  });
});

describe("tab audiences", () => {
  it("gives each viewer the tabs they may open", async () => {
    const tabs = async (as: string) => (await json<PersonProfile>("GET", `/api/v1/people/${NADIA}/profile`, { as })).tabs;
    expect(await tabs(TANVIR)).toEqual(["work", "meetings", "logbook", "leave", "money", "documents", "account", "activity"]);
    expect(await tabs(RAFI)).toEqual(["work", "meetings", "logbook", "account", "activity"]);
    expect(await tabs(NADIA)).toEqual(["work", "meetings", "logbook", "leave", "money", "documents", "activity"]);
    expect(await tabs(AYESHA)).toEqual(["work", "activity"]);
  });

  it("answers 403 on a tab outside the viewer's audience", async () => {
    const allowed: Record<string, readonly string[]> = {
      [TANVIR]: TABS,
      [NADIA]: TABS,
      [RAFI]: ["work", "meetings", "logbook"],
      [AYESHA]: ["work"],
    };
    for (const [as, ok] of Object.entries(allowed)) {
      for (const tab of TABS) expect(await status(as, `/api/v1/people/${NADIA}/${tab}`), `${as} ${tab}`).toBe(ok.includes(tab) ? 200 : 403);
    }
  });

  it("shows the Overview with the project count and the scheduled deactivation to Superadmins", async () => {
    const view = await json<PersonProfile>("GET", `/api/v1/people/${NADIA}/profile`, { as: TANVIR });
    expect(view).toMatchObject({ isSelf: false, projectCount: 2, scheduledDeactivation: null });
    expect(view.person.id).toBe(NADIA);
    expect((await json<PersonProfile>("GET", `/api/v1/people/${NADIA}/profile`, { as: NADIA })).isSelf).toBe(true);
  });

  it("lists work: projects with roles, open cards by project (overdue first) and fund calls for Superadmins", async () => {
    const work = await json<PersonWork>("GET", `/api/v1/people/${NADIA}/work`, { as: TANVIR });
    expect(work.sharedOnly).toBe(false);
    expect(work.projects.map((p) => p.id).sort()).toEqual(["prj_bangla_nlp", "prj_monsoon"]);
    const monsoon = work.cardsByProject.find((g) => g.project.id === "prj_monsoon");
    expect(monsoon?.cards.map((x) => x.reference)).toEqual(["MON-9", "MON-12", "MON-6", "MON-7"]);
    expect(monsoon?.cards[0]).toMatchObject({ overdue: true });
    expect(work.fundCalls?.map((x) => [x.id, x.role])).toEqual([["opp_asr", "team"], ["opp_air", "team"], ["opp_fellowship", "owner"]]);
    const tahmina = await json<PersonWork>("GET", "/api/v1/people/usr_tahmina/work", { as: TANVIR });
    expect(tahmina.fundCalls?.map((x) => [x.id, x.role])).toContainEqual(["opp_asr", "owner"]);
    expect(tahmina.projects.find((p) => p.id === "prj_bangla_nlp")?.role).toBe("lead");
    // The Fund tracker is Superadmin only: Admins get no fund calls.
    expect((await json<PersonWork>("GET", "/api/v1/people/usr_tahmina/work", { as: RAFI })).fundCalls).toBeNull();
  });

  it("shows a project Lead only the projects they share", async () => {
    const work = await json<PersonWork>("GET", `/api/v1/people/${RAFI}/work`, { as: AYESHA });
    expect(work.sharedOnly).toBe(true);
    expect(work.projects.map((p) => p.id)).toEqual(["prj_monsoon"]);
    expect(work.cardsByProject.every((g) => g.project.id === "prj_monsoon")).toBe(true);
    expect(work.fundCalls).toBeNull();
  });

  it("lists meetings, the last 10 Log Book weeks, leave, money without salary, and documents", async () => {
    const meetings = await json<PersonMeetings>("GET", `/api/v1/people/${NADIA}/meetings`, { as: RAFI });
    expect(meetings.upcoming.length).toBeGreaterThan(0);
    const log = await json<PersonLogBook>("GET", `/api/v1/people/${NADIA}/logbook`, { as: RAFI });
    expect(log.exempt).toBe(false);
    expect(log.weeks.length).toBeGreaterThan(0);
    expect(log.weeks.length).toBeLessThanOrEqual(10);
    expect((await json<PersonLogBook>("GET", "/api/v1/people/usr_monir/logbook", { as: RAFI })).exempt).toBe(true);
    const leave = await json<PersonLeave>("GET", `/api/v1/people/${NADIA}/leave`, { as: TANVIR });
    expect(leave.balances.length).toBeGreaterThan(0);
    expect([...leave.upcoming, ...leave.past].map((r) => r.id)).toContain("lvr_nadia_pending");
    const money = await json<PersonMoney>("GET", `/api/v1/people/${NADIA}/money`, { as: NADIA });
    expect(money.requests.map((r) => r.id)).toContain("exp_201");
    expect(JSON.stringify(money)).not.toMatch(/salary/i);
    const docs = await json<PersonDocuments>("GET", `/api/v1/people/${NADIA}/documents`, { as: TANVIR });
    expect(docs.documents.length).toBeGreaterThan(0);
    expect(docs.documents.every((d) => d.person?.id === NADIA)).toBe(true);
  });
});

describe("Superadmin edit profile", () => {
  const edit = (as: string, body: unknown) => call("PATCH", `/api/v1/users/${NADIA}/profile`, { as, body });

  it("is for Superadmins only", async () => {
    for (const as of [RAFI, AYESHA, NADIA]) expect((await edit(as, { title: "Boss" })).status, as).toBe(403);
  });

  it("validates like the person's own edit and names the field", async () => {
    const phone = await edit(TANVIR, { phone: "call me" });
    expect(phone.status).toBe(400);
    expect(((await phone.json()) as { error: { details: { field: string } } }).error.details.field).toBe("phone");
    expect((await edit(TANVIR, { name: "   " })).status).toBe(400);
    expect((await edit(TANVIR, { title: "x".repeat(81) })).status).toBe(400);
    expect((await edit(TANVIR, { avatarFileId: "file_missing" })).status).toBe(400);
    expect((await call("PATCH", "/api/v1/users/usr_missing/profile", { as: TANVIR, body: { title: "Lead" } })).status).toBe(404);
    expect(await audits("person.profile_edited")).toHaveLength(0);
  });

  it("changes the fields and writes one audit line, and nothing when nothing changed", async () => {
    const edited = await json<PersonAccount>("PATCH", `/api/v1/users/${NADIA}/profile`, { as: TANVIR, body: { name: "  Nadia   Karim-Rahman ", title: "Senior Research Assistant", phone: "+880 1712 345678" } });
    expect(edited).toMatchObject({ name: "Nadia Karim-Rahman", title: "Senior Research Assistant", phone: "+880 1712 345678" });
    const lines = await audits("person.profile_edited");
    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatchObject({ actorId: TANVIR, targetId: NADIA });
    expect(lines[0]?.details).toContain("name (Nadia Karim to Nadia Karim-Rahman)");
    await json("PATCH", `/api/v1/users/${NADIA}/profile`, { as: TANVIR, body: { title: "Senior Research Assistant" } });
    expect(await audits("person.profile_edited")).toHaveLength(1);
  });
});

describe("Superadmin changes someone's sign-in email", () => {
  const emailOf = async (id: string) => (await db().select({ email: schema.users.email }).from(schema.users).where(eq(schema.users.id, id)).get())?.email;
  const mailTo = (to: string) => db().select().from(schema.outbox).where(and(eq(schema.outbox.channel, "email"), eq(schema.outbox.recipient, to))).all();
  const editKarim = (as: string, body: unknown) => call("PATCH", `/api/v1/users/${KARIM}/profile`, { as, body });

  it("is for Superadmins only, checks the address, and refuses one another account uses", async () => {
    const before = await emailOf(KARIM);
    expect((await editKarim(RAFI, { email: "karim.new@big-matrix.com" })).status).toBe(403);
    const badAddress = await editKarim(TANVIR, { email: "not an email" });
    expect(badAddress.status).toBe(400);
    expect(((await badAddress.json()) as { error: { details: { field: string } } }).error.details.field).toBe("email");
    const taken = await editKarim(TANVIR, { email: (await emailOf(MISBAH))!.toUpperCase() });
    expect(taken.status).toBe(409);
    expect(((await taken.json()) as { error: { details: { field: string } } }).error.details.field).toBe("email");
    expect(await emailOf(KARIM)).toBe(before);
    expect(await audits("person.email_changed")).toHaveLength(0);
  });

  it("changes it lowercased, with an audit line and a notice to the old and the new address", async () => {
    const old = (await emailOf(KARIM))!;
    const edited = await json<PersonAccount>("PATCH", `/api/v1/users/${KARIM}/profile`, { as: TANVIR, body: { email: "  Karim.Rahman@Big-Matrix.com " } });
    expect(edited.email).toBe("karim.rahman@big-matrix.com");
    expect(await emailOf(KARIM)).toBe("karim.rahman@big-matrix.com");
    const lines = await audits("person.email_changed");
    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatchObject({ actorId: TANVIR, targetId: KARIM });
    expect(lines[0]?.details).toBe(`Email changed from ${old} to karim.rahman@big-matrix.com`);
    expect(await mailTo(old)).toHaveLength(1);
    expect(await mailTo("karim.rahman@big-matrix.com")).toHaveLength(1);
    // The same address again changes nothing.
    await json("PATCH", `/api/v1/users/${KARIM}/profile`, { as: TANVIR, body: { email: "karim.rahman@big-matrix.com" } });
    expect(await audits("person.email_changed")).toHaveLength(1);
  });
});

describe("role and level changes tell the person", () => {
  it("sends role_changed with the audit row, for a role and for a level", async () => {
    const before = (await notices(MISBAH, "role_changed")).length;
    await json("PATCH", `/api/v1/users/${MISBAH}/role`, { as: TANVIR, body: { roleId: "role_research_assistant" } });
    const one = (await notices(MISBAH, "role_changed")).find((n) => (n.payload as { title: string }).title.includes("Research Assistant"));
    expect(one?.payload).toMatchObject({ title: expect.stringContaining("changed your role to Research Assistant"), actorId: TANVIR });
    await json("PATCH", `/api/v1/users/${MISBAH}/role`, { as: TANVIR, body: { level: "admin" } });
    const titles = (await notices(MISBAH, "role_changed")).map((n) => (n.payload as { title: string }).title);
    expect(titles.some((t) => t.includes("gave you Admin permission"))).toBe(true);
    expect((await audits("person.role_changed")).some((a) => a.targetId === MISBAH)).toBe(true);
    // No change, no notice.
    await json("PATCH", `/api/v1/users/${MISBAH}/role`, { as: TANVIR, body: { level: "admin" } });
    expect(await notices(MISBAH, "role_changed")).toHaveLength(before + 2);
  });
});
