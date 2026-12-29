import type { Board, CardDetail, CardSummary, Project } from "@big-brain/types";
import { schema } from "@big-brain/db";
import { eq } from "drizzle-orm";
import { SELF } from "cloudflare:test";
import { beforeAll, describe, expect, it } from "vitest";
import { seed as projectsSeed } from "../src/modules/projects/seed";
import { cardsCompletedBy, projectAccess, projectMemberIds, visibleProjectIds } from "../src/modules/projects/service";
import type { Viewer } from "../src/common/session";
import { call, db, json, seedModule, seedPeople, userRow } from "./helpers";

// Chat rows (channel, members) are written by the chat module's own service; nothing here asserts them.

const viewerOf = async (id: string): Promise<Viewer> => {
  const u = (await userRow(id))!;
  return {
    id: u.id,
    name: u.name,
    email: u.email,
    level: u.permissionLevel,
    roleId: u.roleId,
    status: u.status,
    twoFactorEnabled: u.twoFactorEnabled,
    mustChangePassword: false,
    logbookExempt: false,
    fundTrackerAccess: u.fundTrackerAccess,
    gitOrganizerAccess: u.gitOrganizerAccess,
  };
};

const SEEDED = ["prj_scriptor", "prj_ledger", "prj_monsoon", "prj_bangla_nlp", "prj_website"];
/** Project ids the person sees, leaving out projects other tests create. */
const list = async (as: string, query = "") => {
  const res = await json<{ items: Project[] }>("GET", `/api/v1/projects${query}`, { as });
  return { items: res.items.filter((p) => SEEDED.includes(p.id)) };
};

beforeAll(async () => {
  await seedPeople();
  await seedModule(projectsSeed);
});

describe("projects: reading", () => {
  it("shows a Member only their own active projects, an Admin all", async () => {
    expect((await list("usr_misbah")).items.map((p) => p.id).sort()).toEqual(["prj_ledger", "prj_scriptor"]);
    expect((await list("usr_nadia")).items.map((p) => p.id).sort()).toEqual(["prj_bangla_nlp", "prj_monsoon"]);
    const admin = await list("usr_farhan");
    expect(admin.items.map((p) => p.id)).toEqual(expect.arrayContaining(["prj_scriptor", "prj_ledger", "prj_monsoon", "prj_bangla_nlp"]));
    expect(admin.items.some((p) => p.id === "prj_website")).toBe(false);
    expect((await list("usr_farhan", "?status=all")).items.some((p) => p.id === "prj_website")).toBe(true);
    expect((await list("usr_misbah", "?status=all&entity=lab")).items).toEqual([]);
  });

  it("returns the project record with roles, counts and permissions", async () => {
    const p = await json<Project>("GET", "/api/v1/projects/prj_scriptor", { as: "usr_misbah" });
    expect(p.key).toBe("SCR");
    expect(p.members.find((m) => m.projectRole === "overseer")?.person.id).toBe("usr_rafi");
    expect(p.members.find((m) => m.projectRole === "lead")?.person.id).toBe("usr_farhan");
    expect(p.myRole).toBe("member");
    expect(p.permissions).toEqual({ canEdit: true, canManage: false });
    expect(p.boards[0]?.cardCount).toBeGreaterThan(5);
    expect(p.openCardCount).toBeGreaterThan(0);
  });

  it("refuses an outsider on the project, board, card and lists", async () => {
    expect((await call("GET", "/api/v1/projects/prj_scriptor", { as: "usr_nadia" })).status).toBe(403);
    expect((await call("GET", "/api/v1/boards/brd_scriptor", { as: "usr_nadia" })).status).toBe(403);
    expect((await call("GET", "/api/v1/cards/crd_scr43", { as: "usr_nadia" })).status).toBe(403);
    expect((await call("GET", "/api/v1/cards/SCR-43", { as: "usr_nadia" })).status).toBe(403);
    expect((await call("POST", "/api/v1/lists/lane_scriptor_1/cards", { as: "usr_nadia", body: { title: "Sneaky" } })).status).toBe(403);
    expect((await call("GET", "/api/v1/projects/prj_scriptor/files", { as: "usr_nadia" })).status).toBe(403);
    expect((await call("GET", "/api/v1/projects/prj_nope", { as: "usr_farhan" })).status).toBe(404);
    expect((await call("GET", "/api/v1/projects")).status).toBe(401);
  });

  it("reads a board with lanes, cards, labels and a card by reference", async () => {
    const board = await json<Board>("GET", "/api/v1/boards/brd_scriptor", { as: "usr_misbah" });
    expect(board.lanes.map((l) => l.name)).toEqual(["Backlog", "To do", "In progress", "Review", "Done"]);
    expect(board.lanes[2]?.wipLimit).toBe(4);
    expect(board.lanes[4]?.done).toBe(true);
    expect(board.labels.length).toBeGreaterThan(2);
    const card = board.cards.find((c) => c.ref === "SCR-43");
    expect(card).toMatchObject({ id: "crd_scr43", laneId: "lane_scriptor_1", done: false });
    expect(card?.assignees.map((a) => a.id)).toEqual(["usr_misbah"]);
    const detail = await json<CardDetail>("GET", "/api/v1/cards/scr-43", { as: "usr_misbah" });
    expect(detail.id).toBe("crd_scr43");
    expect(detail.history[0]?.kind).toBeDefined();
    expect(detail.permissions.canEdit).toBe(true);
  });

  it("counts cards in the Review lane as finished, like Done", async () => {
    const board = await json<Board>("GET", "/api/v1/boards/brd_scriptor", { as: "usr_misbah" });
    const lane = (name: string) => board.lanes.find((l) => l.name === name)!.id;
    const inLane = (name: string) => board.cards.filter((c) => c.laneId === lane(name));
    expect(inLane("Review").length).toBeGreaterThan(0);
    expect(inLane("Review").every((c) => c.done)).toBe(true);
    expect(inLane("Done").every((c) => c.done)).toBe(true);
    expect(inLane("In progress").every((c) => !c.done)).toBe(true);
    const p = await json<Project>("GET", "/api/v1/projects/prj_scriptor", { as: "usr_misbah" });
    const unfinished = board.cards.filter((c) => !c.done).length;
    expect(p.openCardCount).toBe(unfinished);
  });

  it("lists activity and files newest first", async () => {
    const act = await json<{ items: { at: string }[] }>("GET", "/api/v1/projects/prj_scriptor/activity", { as: "usr_misbah" });
    expect(act.items.length).toBeGreaterThan(5);
    expect(act.items.map((e) => e.at)).toEqual([...act.items.map((e) => e.at)].sort().reverse());
    const files = await json<{ items: { name: string; card: { ref: string } }[] }>("GET", "/api/v1/projects/prj_scriptor/files", { as: "usr_misbah" });
    expect(files.items.some((f) => f.name === "pdf-export-spec.pdf")).toBe(true);
  });
});

describe("projects: creating and managing", () => {
  it("lets an Admin create a project with a board, lanes, labels and a key; a Member cannot", async () => {
    const body = { name: "Atlas Maps", entityIds: ["solutions", "lab"], leadId: "usr_misbah", memberIds: ["usr_karim"] };
    expect((await call("POST", "/api/v1/projects", { as: "usr_misbah", body })).status).toBe(403);
    const made = await json<Project>("POST", "/api/v1/projects", { as: "usr_farhan", body, status: 201 });
    expect(made.key).toBe("AM");
    expect(made.entityIds).toEqual(["solutions", "lab"]);
    expect(made.members.map((m) => [m.person.id, m.projectRole]).sort()).toEqual([
      ["usr_farhan", "overseer"],
      ["usr_karim", "member"],
      ["usr_misbah", "lead"],
    ]);
    const board = await json<Board>("GET", `/api/v1/boards/${made.boards[0]!.id}`, { as: "usr_misbah" });
    expect(board.lanes.map((l) => l.name)).toEqual(["To do", "In progress", "Review", "Done"]);
    expect(board.lanes.every((l) => l.wipLimit === null)).toBe(true);
    expect(board.labels).toHaveLength(5);
    expect((await call("POST", "/api/v1/projects", { as: "usr_farhan", body })).status).toBe(409);
    expect((await call("POST", "/api/v1/projects", { as: "usr_farhan", body: { ...body, name: "", leadId: "" } })).status).toBe(400);
  });

  it("needs a second person when the creator is the Lead", async () => {
    const solo = { name: "Solo Work", entityIds: ["lab"], leadId: "usr_farhan", memberIds: [] };
    expect((await call("POST", "/api/v1/projects", { as: "usr_farhan", body: solo })).status).toBe(400);
    const ok = await json<Project>("POST", "/api/v1/projects", { as: "usr_farhan", body: { ...solo, memberIds: ["usr_karim"] }, status: 201 });
    expect(ok.members.find((m) => m.projectRole === "overseer")?.person.id).toBe("usr_karim");
  });

  it("lets a Lead manage members and settings; a plain member cannot", async () => {
    // Monsoon: Ayesha is Lead (a Member-level account), Nadia a member, Rafi Overseer.
    expect((await call("POST", "/api/v1/projects/prj_monsoon/members", { as: "usr_nadia", body: { personId: "usr_karim" } })).status).toBe(403);
    expect((await call("PATCH", "/api/v1/projects/prj_monsoon", { as: "usr_nadia", body: { description: "x" } })).status).toBe(403);
    const added = await json<Project>("POST", "/api/v1/projects/prj_monsoon/members", { as: "usr_ayesha", body: { personId: "usr_karim", role: "member" }, status: 201 });
    expect(added.members.some((m) => m.person.id === "usr_karim")).toBe(true);
    expect((await call("POST", "/api/v1/projects/prj_monsoon/members", { as: "usr_ayesha", body: { personId: "usr_karim" } })).status).toBe(409);
    expect(await projectMemberIds(db(), "prj_monsoon")).toContain("usr_karim");
    const edited = await json<Project>("PATCH", "/api/v1/projects/prj_monsoon", { as: "usr_ayesha", body: { description: "Rain sensors." } });
    expect(edited.description).toBe("Rain sensors.");
    const removed = await json<Project>("DELETE", "/api/v1/projects/prj_monsoon/members/usr_karim", { as: "usr_ayesha" });
    expect(removed.members.some((m) => m.person.id === "usr_karim")).toBe(false);
    expect((await call("GET", "/api/v1/projects/prj_monsoon", { as: "usr_karim" })).status).toBe(403);
    // Added again after removal.
    await json("POST", "/api/v1/projects/prj_monsoon/members", { as: "usr_ayesha", body: { personId: "usr_karim" }, status: 201 });
    expect(await projectMemberIds(db(), "prj_monsoon")).toContain("usr_karim");
  });

  it("keeps exactly one Overseer and at least one Lead", async () => {
    // The Overseer cannot be demoted or removed, the only Lead neither.
    expect((await call("PATCH", "/api/v1/projects/prj_monsoon/members/usr_rafi", { as: "usr_ayesha", body: { role: "member" } })).status).toBe(400);
    expect((await call("DELETE", "/api/v1/projects/prj_monsoon/members/usr_rafi", { as: "usr_ayesha" })).status).toBe(400);
    expect((await call("PATCH", "/api/v1/projects/prj_monsoon/members/usr_ayesha", { as: "usr_ayesha", body: { role: "member" } })).status).toBe(400);
    expect((await call("DELETE", "/api/v1/projects/prj_monsoon/members/usr_ayesha", { as: "usr_ayesha" })).status).toBe(400);
    // Naming a new Overseer turns the old one into a member.
    const p = await json<Project>("PATCH", "/api/v1/projects/prj_monsoon/members/usr_nadia", { as: "usr_ayesha", body: { role: "overseer" } });
    expect(p.members.filter((m) => m.projectRole === "overseer").map((m) => m.person.id)).toEqual(["usr_nadia"]);
    expect(p.members.find((m) => m.person.id === "usr_rafi")?.projectRole).toBe("member");
    // A second Lead can then replace the first.
    await json("PATCH", "/api/v1/projects/prj_monsoon/members/usr_tahmina", { as: "usr_ayesha", body: { role: "lead" } });
    const after = await json<Project>("PATCH", "/api/v1/projects/prj_monsoon/members/usr_ayesha", { as: "usr_ayesha", body: { role: "member" } });
    expect(after.members.filter((m) => m.projectRole === "lead").map((m) => m.person.id)).toEqual(["usr_tahmina"]);
    // Ayesha is now a plain member and can no longer manage.
    expect((await call("PATCH", "/api/v1/projects/prj_monsoon", { as: "usr_ayesha", body: { description: "no" } })).status).toBe(403);
  });

  it("archives and restores a project; an archived board is read-only", async () => {
    // Ledger: Rafi is Lead.
    expect((await call("POST", "/api/v1/projects/prj_ledger/archive", { as: "usr_misbah" })).status).toBe(403);
    const archived = await json<Project>("POST", "/api/v1/projects/prj_ledger/archive", { as: "usr_rafi" });
    expect(archived.status).toBe("archived");
    expect(archived.permissions.canEdit).toBe(false);
    expect((await list("usr_misbah")).items.map((p) => p.id)).toEqual(["prj_scriptor"]);
    expect((await call("POST", "/api/v1/lists/lane_ledger_1/cards", { as: "usr_misbah", body: { title: "Nope" } })).status).toBe(409);
    expect((await call("POST", "/api/v1/projects/prj_ledger/members", { as: "usr_rafi", body: { personId: "usr_imran" } })).status).toBe(409);
    const board = await json<Board>("GET", "/api/v1/boards/brd_ledger", { as: "usr_misbah" });
    expect(board.project.permissions.canEdit).toBe(false);
    const restored = await json<Project>("POST", "/api/v1/projects/prj_ledger/restore", { as: "usr_rafi" });
    expect(restored.status).toBe("active");
    expect((await json<CardSummary>("POST", "/api/v1/lists/lane_ledger_1/cards", { as: "usr_misbah", body: { title: "Back again" }, status: 201 })).title).toBe("Back again");
  });
});

describe("projects: boards and cards", () => {
  it("adds and renames lanes, sets a limit and reorders them", async () => {
    const lane = await json<{ id: string; name: string; done: boolean }>("POST", "/api/v1/boards/brd_scriptor/lists", { as: "usr_misbah", body: { name: "QA" }, status: 201 });
    expect(lane.name).toBe("QA");
    expect((await call("POST", "/api/v1/boards/brd_scriptor/lists", { as: "usr_misbah", body: { name: "qa" } })).status).toBe(409);
    let board = await json<Board>("GET", "/api/v1/boards/brd_scriptor", { as: "usr_misbah" });
    expect(board.lanes.map((l) => l.name)).toEqual(["Backlog", "To do", "In progress", "Review", "QA", "Done"]);
    const limited = await json<{ wipLimit: number }>("PATCH", `/api/v1/lists/${lane.id}`, { as: "usr_misbah", body: { wipLimit: 2, name: "Testing" } });
    expect(limited.wipLimit).toBe(2);
    expect((await call("PATCH", `/api/v1/lists/${lane.id}`, { as: "usr_misbah", body: { wipLimit: 0 } })).status).toBe(400);
    const moved = await json<{ items: { name: string }[] }>("POST", `/api/v1/lists/${lane.id}/move`, { as: "usr_misbah", body: { index: 0 } });
    expect(moved.items.map((l) => l.name)).toEqual(["Testing", "Backlog", "To do", "In progress", "Review", "Done"]);
    board = await json<Board>("GET", "/api/v1/boards/brd_scriptor", { as: "usr_misbah" });
    expect(board.lanes[0]?.name).toBe("Testing");
  });

  it("gives each new card the next reference and puts it last in its lane", async () => {
    const a = await json<CardSummary>("POST", "/api/v1/lists/lane_scriptor_0/cards", { as: "usr_misbah", body: { boardId: "brd_scriptor", title: "First new" }, status: 201 });
    const b = await json<CardSummary>("POST", "/api/v1/lists/lane_scriptor_0/cards", { as: "usr_misbah", body: { title: "Second new" }, status: 201 });
    expect(a.ref).toBe("SCR-46");
    expect(b.ref).toBe("SCR-47");
    expect(a.watching).toBe(true);
    const board = await json<Board>("GET", "/api/v1/boards/brd_scriptor", { as: "usr_misbah" });
    const backlog = board.cards.filter((c) => c.laneId === "lane_scriptor_0").map((c) => c.ref);
    expect(backlog.slice(-2)).toEqual(["SCR-46", "SCR-47"]);
    expect((await call("POST", "/api/v1/lists/lane_scriptor_0/cards", { as: "usr_misbah", body: { title: "  " } })).status).toBe(400);
    expect((await call("POST", "/api/v1/lists/lane_scriptor_0/cards", { as: "usr_misbah", body: { boardId: "brd_ledger", title: "x" } })).status).toBe(400);
  });

  it("moves a card between lanes and within a lane, and tracks completion", async () => {
    const card = await json<CardSummary>("POST", "/api/v1/lists/lane_scriptor_1/cards", { as: "usr_misbah", body: { title: "Mover" }, status: 201 });
    const order = async (lane: string) => (await json<Board>("GET", "/api/v1/boards/brd_scriptor", { as: "usr_misbah" })).cards.filter((c) => c.laneId === lane).map((c) => c.ref);
    const before = await order("lane_scriptor_2");
    const moved = await json<CardSummary>("POST", `/api/v1/cards/${card.id}/move`, { as: "usr_misbah", body: { listId: "lane_scriptor_2", position: 0 } });
    expect(moved.laneId).toBe("lane_scriptor_2");
    expect(await order("lane_scriptor_2")).toEqual([card.ref, ...before]);
    await json("POST", `/api/v1/cards/${card.id}/move`, { as: "usr_misbah", body: { listId: "lane_scriptor_2", position: 1 } });
    expect((await order("lane_scriptor_2"))[1]).toBe(card.ref);
    const detail = await json<CardDetail>("GET", `/api/v1/cards/${card.id}`, { as: "usr_misbah" });
    expect(detail.history[0]?.summary).toBe("moved this card from To do to In progress");
    expect((await call("POST", `/api/v1/cards/${card.id}/move`, { as: "usr_misbah", body: { listId: "lane_ledger_1", position: 0 } })).status).toBe(400);
    // Into Done: counted as completed by the mover.
    const t0 = Date.now() - 1000;
    const done = await json<CardSummary>("POST", `/api/v1/cards/${card.id}/move`, { as: "usr_misbah", body: { listId: "lane_scriptor_4", position: 0 } });
    expect(done.done).toBe(true);
    const completed = await cardsCompletedBy(db(), "usr_misbah", t0, Date.now() + 1000);
    expect(completed).toEqual([{ reference: card.ref, title: "Mover", projectName: "Scriptor" }]);
    await json("POST", `/api/v1/cards/${card.id}/move`, { as: "usr_misbah", body: { listId: "lane_scriptor_1", position: 0 } });
    expect(await cardsCompletedBy(db(), "usr_misbah", t0, Date.now() + 1000)).toEqual([]);
  });

  it("sets a card's priority: three levels, history, and a bad level is refused", async () => {
    const before = await json<CardDetail>("GET", "/api/v1/cards/crd_scr43", { as: "usr_misbah" });
    expect(before.priority).toBe("low");
    const high = await json<CardDetail>("PATCH", "/api/v1/cards/crd_scr43", { as: "usr_misbah", body: { priority: "high" } });
    expect(high.priority).toBe("high");
    expect(high.history.some((h) => h.summary === "set the priority to High")).toBe(true);
    const board = await json<Board>("GET", "/api/v1/boards/brd_scriptor", { as: "usr_misbah" });
    expect(board.cards.find((c) => c.id === "crd_scr43")?.priority).toBe("high");
    expect((await call("PATCH", "/api/v1/cards/crd_scr43", { as: "usr_misbah", body: { priority: "urgent" } })).status).toBe(400);
    expect((await call("PATCH", "/api/v1/cards/crd_scr43", { as: "usr_nadia", body: { priority: "low" } })).status).toBeGreaterThanOrEqual(403);
    await json<CardDetail>("PATCH", "/api/v1/cards/crd_scr43", { as: "usr_misbah", body: { priority: "low" } });
  });

  it("edits a card: title, dates, labels, assignees, with history and a notification", async () => {
    const body = { title: "Export to DOCX (styles)", dueOn: "2026-12-01", startOn: "2026-11-25", labelIds: ["lbl_scriptor_docs"], assigneeIds: ["usr_misbah", "usr_imran"] };
    const card = await json<CardDetail>("PATCH", "/api/v1/cards/crd_scr43", { as: "usr_misbah", body });
    expect(card.title).toBe(body.title);
    expect(card.dueOn).toBe("2026-12-01");
    expect(card.labels.map((l) => l.id)).toEqual(["lbl_scriptor_docs"]);
    expect(card.assignees.map((a) => a.id)).toEqual(["usr_misbah", "usr_imran"]);
    expect(card.watchers.map((w) => w.id)).toContain("usr_imran");
    expect(card.history.map((h) => h.kind)).toEqual(expect.arrayContaining(["card_updated", "card_dates", "card_labels", "card_assigned"]));
    const notes = await db().select().from(schema.notifications).where(eq(schema.notifications.userId, "usr_imran")).all();
    expect(notes.some((n) => n.kind === "card_assigned" && n.payload.link === "/projects/board/?id=prj_scriptor&card=SCR-43")).toBe(true);
    expect((await call("PATCH", "/api/v1/cards/crd_scr43", { as: "usr_misbah", body: { assigneeIds: ["usr_nadia"] } })).status).toBe(400);
    expect((await call("PATCH", "/api/v1/cards/crd_scr43", { as: "usr_misbah", body: { dueOn: "2026-11-01" } })).status).toBe(400);
    expect((await call("PATCH", "/api/v1/cards/crd_scr43", { as: "usr_misbah", body: { labelIds: ["lbl_ledger_bug"] } })).status).toBe(400);
    const cleared = await json<CardDetail>("PATCH", "/api/v1/cards/crd_scr43", { as: "usr_misbah", body: { dueOn: null, labelIds: [] } });
    expect(cleared.dueOn).toBeNull();
    expect(cleared.labels).toEqual([]);
  });

  it("keeps order when a lane's position gaps run out", async () => {
    const order = async () => (await json<Board>("GET", "/api/v1/boards/brd_scriptor", { as: "usr_misbah" })).cards.filter((c) => c.laneId === "lane_scriptor_3").map((c) => c.ref);
    const base = await order();
    const fresh: string[] = [];
    for (let i = 0; i < 36; i += 1) {
      const card = await json<CardSummary>("POST", "/api/v1/lists/lane_scriptor_3/cards", { as: "usr_misbah", body: { title: `Squeeze ${i}` }, status: 201 });
      await json("POST", `/api/v1/cards/${card.id}/move`, { as: "usr_misbah", body: { listId: "lane_scriptor_3", position: 1 } });
      fresh.unshift(card.ref);
    }
    expect(await order()).toEqual([base[0], ...fresh, ...base.slice(1)]);
  });

  it("archives and restores a card", async () => {
    const card = await json<CardSummary>("POST", "/api/v1/lists/lane_scriptor_0/cards", { as: "usr_misbah", body: { title: "Short lived" }, status: 201 });
    const gone = await json<CardSummary>("DELETE", `/api/v1/cards/${card.id}`, { as: "usr_misbah" });
    expect(gone.archivedAt).not.toBeNull();
    expect((await json<Board>("GET", "/api/v1/boards/brd_scriptor", { as: "usr_misbah" })).cards.some((c) => c.id === card.id)).toBe(false);
    expect((await call("PATCH", `/api/v1/cards/${card.id}`, { as: "usr_misbah", body: { title: "x" } })).status).toBe(409);
    const back = await json<CardSummary>("POST", `/api/v1/cards/${card.id}/restore`, { as: "usr_misbah" });
    expect(back.archivedAt).toBeNull();
    expect((await json<Board>("GET", "/api/v1/boards/brd_scriptor", { as: "usr_misbah" })).cards.some((c) => c.id === card.id)).toBe(true);
  });

  it("handles checklist items, attachments and watching", async () => {
    const id = "crd_scr45";
    let card = await json<CardDetail>("POST", `/api/v1/cards/${id}/checklists`, { as: "usr_misbah", body: { text: "Write tests" }, status: 201 });
    const base = card.checklistItems.length;
    card = await json<CardDetail>("POST", `/api/v1/cards/${id}/checklists`, { as: "usr_misbah", body: { text: "Ship it" }, status: 201 });
    const [first, second] = card.checklistItems.slice(-2);
    expect(card.checklist).toEqual({ done: card.checklistItems.filter((i) => i.done).length, total: base + 1 });
    card = await json<CardDetail>("PATCH", `/api/v1/checklist-items/${second!.id}`, { as: "usr_misbah", body: { done: true } });
    expect(card.checklistItems.find((i) => i.id === second!.id)).toMatchObject({ done: true, doneBy: { id: "usr_misbah" } });
    card = await json<CardDetail>("PATCH", `/api/v1/checklist-items/${second!.id}`, { as: "usr_misbah", body: { position: 0 } });
    expect(card.checklistItems[0]?.id).toBe(second!.id);
    card = await json<CardDetail>("DELETE", `/api/v1/checklist-items/${first!.id}`, { as: "usr_misbah" });
    expect(card.checklistItems.some((i) => i.id === first!.id)).toBe(false);
    card = await json<CardDetail>("POST", `/api/v1/cards/${id}/attachments`, { as: "usr_misbah", body: { name: "spec.pdf", sizeBytes: 2048, mimeType: "application/pdf" }, status: 201 });
    expect(card.attachments.at(-1)).toMatchObject({ name: "spec.pdf", sizeBytes: 2048 });
    expect((await call("POST", `/api/v1/cards/${id}/attachments`, { as: "usr_misbah", body: { name: "huge.bin", sizeBytes: 26 * 1024 * 1024, mimeType: "x/y" } })).status).toBe(400);
    card = await json<CardDetail>("DELETE", `/api/v1/cards/${id}/watchers`, { as: "usr_misbah" });
    expect(card.watching).toBe(false);
    card = await json<CardDetail>("POST", `/api/v1/cards/${id}/watchers`, { as: "usr_misbah" });
    expect(card.watching).toBe(true);
  });

  it("stores attachment bytes and serves them back to project members only", async () => {
    const id = "crd_scr45";
    const bytes = "attachment bytes 123";
    const up = await json<{ fileId: string; uploadUrl: string }>("POST", "/api/v1/files/upload-url", {
      as: "usr_misbah",
      body: { fileName: "notes.txt", contentType: "text/plain", size: bytes.length, ownerModule: "card" },
    });
    const target = new URL(up.uploadUrl);
    const put = await SELF.fetch(`https://brain.test${target.pathname}${target.search}`, { method: "PUT", headers: { "content-type": "text/plain" }, body: bytes });
    expect(put.status).toBe(200);
    const card = await json<CardDetail>("POST", `/api/v1/cards/${id}/attachments`, { as: "usr_misbah", body: { name: "ignored.txt", sizeBytes: 1, mimeType: "x/y", fileId: up.fileId }, status: 201 });
    const added = card.attachments.at(-1);
    expect(added).toMatchObject({ name: "notes.txt", sizeBytes: bytes.length, fileId: up.fileId });
    const files = await json<{ items: { fileId?: string; name: string }[] }>("GET", "/api/v1/projects/prj_scriptor/files", { as: "usr_misbah" });
    expect(files.items.find((f) => f.fileId === up.fileId)?.name).toBe("notes.txt");

    const link = await json<{ url: string }>("GET", `/api/v1/files/${up.fileId}/url`, { as: "usr_farhan" });
    const download = new URL(link.url);
    const res = await SELF.fetch(`https://brain.test${download.pathname}${download.search}`);
    expect(res.status).toBe(200);
    expect(await res.text()).toBe(bytes);
    expect((await call("GET", `/api/v1/files/${up.fileId}/url`, { as: "usr_nadia" })).status).toBe(404);
  });

  it("adds comments with mentions, notifies, and lets only the author edit", async () => {
    const card = await json<CardDetail>("POST", "/api/v1/cards/crd_scr43/comments", { as: "usr_misbah", body: { text: "Ready for review @Farhan, thanks @Nadia" }, status: 201 });
    const comment = card.comments.at(-1)!;
    expect(comment.mentions.map((m) => m.id)).toEqual(["usr_farhan"]);
    expect(card.commentCount).toBe(card.comments.length);
    const notes = await db().select().from(schema.notifications).where(eq(schema.notifications.userId, "usr_farhan")).all();
    expect(notes.some((n) => n.kind === "mention" && n.payload.title.includes("SCR-43"))).toBe(true);
    expect((await call("PATCH", `/api/v1/cards/crd_scr43/comments/${comment.id}`, { as: "usr_farhan", body: { text: "hijack" } })).status).toBe(403);
    const edited = await json<CardDetail>("PATCH", `/api/v1/cards/crd_scr43/comments/${comment.id}`, { as: "usr_misbah", body: { text: "Ready for review" } });
    expect(edited.comments.at(-1)).toMatchObject({ text: "Ready for review", editedAt: expect.any(String) });
    expect((await call("POST", "/api/v1/cards/crd_scr43/comments", { as: "usr_misbah", body: { text: "   " } })).status).toBe(400);
  });
});

describe("projects: services", () => {
  it("projectAccess passes Admins, members and refuses outsiders", async () => {
    const admin = await projectAccess(db(), await viewerOf("usr_tanvir"), "prj_scriptor");
    expect(admin).toMatchObject({ isMember: false, role: null, canManage: true, archived: false, name: "Scriptor", entityScope: "solutions" });
    const member = await projectAccess(db(), await viewerOf("usr_misbah"), "prj_scriptor");
    expect(member).toMatchObject({ isMember: true, role: "member", canManage: false });
    const lead = await projectAccess(db(), await viewerOf("usr_farhan"), "prj_scriptor");
    expect(lead).toMatchObject({ isMember: true, role: "lead", canManage: true });
    await expect(projectAccess(db(), await viewerOf("usr_nadia"), "prj_scriptor")).rejects.toMatchObject({ code: "forbidden" });
    await expect(projectAccess(db(), await viewerOf("usr_nadia"), "prj_nope")).rejects.toMatchObject({ code: "not_found" });
    expect((await projectAccess(db(), await viewerOf("usr_tanvir"), "prj_website")).archived).toBe(true);
  });

  it("projectMemberIds and visibleProjectIds follow membership and exclude archived projects", async () => {
    expect((await projectMemberIds(db(), "prj_scriptor")).sort()).toEqual(["usr_farhan", "usr_imran", "usr_karim", "usr_misbah", "usr_rafi"]);
    expect((await visibleProjectIds(db(), await viewerOf("usr_misbah"))).filter((id) => SEEDED.includes(id)).sort()).toEqual(["prj_ledger", "prj_scriptor"]);
    const all = await visibleProjectIds(db(), await viewerOf("usr_tanvir"));
    expect(all).toEqual(expect.arrayContaining(["prj_scriptor", "prj_ledger", "prj_monsoon", "prj_bangla_nlp"]));
    expect(all).not.toContain("prj_website");
    expect(await visibleProjectIds(db(), await viewerOf("usr_nadia"))).not.toContain("prj_scriptor");
  });
});
