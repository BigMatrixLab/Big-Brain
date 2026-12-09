import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createApiClient } from "../client";
import { resetMockSettings, setMockSettings } from "../mock/scenario";
import { mentionHandle, placeAt, projectKey, resetMockProjects } from "./projects";

const api = createApiClient({ mode: "mock" });
const as = (viewerId: string) => setMockSettings({ viewerId });

beforeEach(() => {
  resetMockProjects();
  setMockSettings({ scenario: "normal", delayMs: 0, viewerId: "usr_misbah" });
});
afterEach(() => resetMockSettings());

describe("helpers", () => {
  it("makes project keys from names and keeps them unique", () => {
    expect(projectKey("Scriptor")).toBe("SCR");
    expect(projectKey("Ledger Mobile")).toBe("LM");
    expect(projectKey("Bangla NLP Corpus")).toBe("BNC");
    expect(projectKey("Scriptor 2", ["S2"])).toBe("S22");
    expect(projectKey("Scribe", ["SCR"])).toBe("SCR2");
    expect(projectKey("!!")).toBe("PRJ");
  });

  it("uses the first name as the mention handle, skipping titles", () => {
    expect(mentionHandle("Dr Monir Uddin")).toBe("Monir");
    expect(mentionHandle("Nadia Karim")).toBe("Nadia");
  });

  it("places an item at an index without mutating", () => {
    const list = ["a", "b", "c"];
    expect(placeAt(list, "a", 2)).toEqual(["b", "c", "a"]);
    expect(placeAt(list, "c", 0)).toEqual(["c", "a", "b"]);
    expect(placeAt(list, "d", 99)).toEqual(["a", "b", "c", "d"]);
    expect(list).toEqual(["a", "b", "c"]);
  });
});

describe("who sees which projects", () => {
  it("shows Members only their own projects", async () => {
    const list = await api.projects.list({ status: "all" });
    expect(list.map((p) => p.id).sort()).toEqual(["prj_ledger", "prj_scriptor"]);
    expect(list.every((p) => p.permissions.canEdit)).toBe(true);
  });

  it("shows Admins and Superadmins every project and filters by entity, status and search", async () => {
    as("usr_farhan");
    expect((await api.projects.list()).length).toBe(4);
    expect((await api.projects.list({ status: "all" })).length).toBe(5);
    expect((await api.projects.list({ status: "archived" })).map((p) => p.id)).toEqual(["prj_website"]);
    expect((await api.projects.list({ entity: "lab" })).map((p) => p.id).sort()).toEqual(["prj_bangla_nlp", "prj_monsoon"]);
    expect((await api.projects.list({ search: "ledger" })).map((p) => p.id)).toEqual(["prj_ledger"]);
    as("usr_tanvir");
    expect((await api.projects.list({ status: "all" })).length).toBe(5);
  });

  it("refuses a project the Member is not in, and its board, cards, files and activity", async () => {
    await expect(api.projects.get("prj_monsoon")).rejects.toMatchObject({ code: "forbidden" });
    await expect(api.projects.board("brd_monsoon")).rejects.toMatchObject({ code: "forbidden" });
    await expect(api.projects.card("MON-6")).rejects.toMatchObject({ code: "forbidden" });
    await expect(api.projects.files("prj_monsoon")).rejects.toMatchObject({ code: "forbidden" });
    await expect(api.projects.activity("prj_monsoon")).rejects.toMatchObject({ code: "forbidden" });
    await expect(api.projects.moveCard("crd_mon6", { laneId: "lane_monsoon_3", index: 0 })).rejects.toMatchObject({ code: "forbidden" });
  });

  it("lets the Lab member work only in Lab projects", async () => {
    as("usr_nadia");
    const ids = (await api.projects.list()).map((p) => p.id).sort();
    expect(ids).toEqual(["prj_bangla_nlp", "prj_monsoon"]);
    await expect(api.projects.get("prj_scriptor")).rejects.toMatchObject({ code: "forbidden" });
  });

  it("returns not_found for a project that does not exist", async () => {
    await expect(api.projects.get("prj_nope")).rejects.toMatchObject({ code: "not_found" });
  });
});

describe("creating and managing projects", () => {
  const input = { name: "Field Survey App", entityIds: ["lab" as const], leadId: "usr_nadia", memberIds: ["usr_ayesha"], description: "Forms for field work." };

  it("allows only Admins and Superadmins to create projects", async () => {
    await expect(api.projects.create(input)).rejects.toMatchObject({ code: "forbidden" });
    as("usr_farhan");
    const project = await api.projects.create(input);
    expect(project.key).toBe("FSA");
    expect(project.members.find((m) => m.person.id === "usr_nadia")?.projectRole).toBe("lead");
    expect(project.members.find((m) => m.person.id === "usr_farhan")?.projectRole).toBe("overseer");
    expect(project.boards).toHaveLength(1);
    const board = await api.projects.board(project.boards[0]!.id);
    expect(board.lanes.map((l) => l.name)).toEqual(["To do", "In progress", "Review", "Done"]);
    // The new lead sees it.
    as("usr_nadia");
    expect((await api.projects.list()).some((p) => p.id === project.id)).toBe(true);
  });

  it("checks the name, entity and duplicates", async () => {
    as("usr_tanvir");
    await expect(api.projects.create({ ...input, name: "  " })).rejects.toMatchObject({ code: "invalid_input" });
    await expect(api.projects.create({ ...input, entityIds: [] })).rejects.toMatchObject({ code: "invalid_input" });
    await expect(api.projects.create({ ...input, name: "scriptor" })).rejects.toMatchObject({ code: "conflict" });
  });

  it("lets Leads and the Overseer edit settings, but not plain members", async () => {
    await expect(api.projects.update("prj_scriptor", { name: "Scriptor 2" })).rejects.toMatchObject({ code: "forbidden" });
    as("usr_farhan"); // Lead of Scriptor
    expect((await api.projects.update("prj_scriptor", { description: "New text" })).description).toBe("New text");
    as("usr_ayesha"); // Overseer of Bangla NLP, Lead of Monsoon
    expect((await api.projects.update("prj_bangla_nlp", { name: "Bangla NLP" })).name).toBe("Bangla NLP");
    const activity = await api.projects.activity("prj_bangla_nlp");
    expect(activity[0]).toMatchObject({ kind: "project_updated", summary: "renamed the project to Bangla NLP" });
  });

  it("keeps exactly one Overseer and at least one Lead", async () => {
    as("usr_farhan");
    await expect(api.projects.removeMember("prj_scriptor", "usr_rafi")).rejects.toMatchObject({ code: "invalid_input" });
    await expect(api.projects.setMemberRole("prj_scriptor", "usr_farhan", "member")).rejects.toMatchObject({ code: "invalid_input" });
    const p = await api.projects.setMemberRole("prj_scriptor", "usr_imran", "overseer");
    expect(p.members.filter((m) => m.projectRole === "overseer").map((m) => m.person.id)).toEqual(["usr_imran"]);
    expect(p.members.find((m) => m.person.id === "usr_rafi")?.projectRole).toBe("member");
    const removed = await api.projects.removeMember("prj_scriptor", "usr_rafi");
    expect(removed.members.some((m) => m.person.id === "usr_rafi")).toBe(false);
    const added = await api.projects.addMember("prj_scriptor", "usr_rafi", "lead");
    expect(added.members.filter((m) => m.projectRole === "lead")).toHaveLength(2);
    await expect(api.projects.addMember("prj_scriptor", "usr_jamal")).rejects.toMatchObject({ code: "invalid_input" });
  });

  it("archives and restores, and an archived project is read-only", async () => {
    as("usr_farhan");
    const archived = await api.projects.archive("prj_scriptor");
    expect(archived.status).toBe("archived");
    expect(archived.permissions.canEdit).toBe(false);
    await expect(api.projects.createCard("brd_scriptor", { laneId: "lane_scriptor_1", title: "x" })).rejects.toMatchObject({ code: "conflict" });
    expect((await api.projects.restore("prj_scriptor")).status).toBe("active");
  });
});

describe("boards and cards", () => {
  it("seeds lanes and cards with due, overdue, checklists and comments", async () => {
    const board = await api.projects.board("brd_scriptor");
    expect(board.lanes.map((l) => l.name)).toEqual(["Backlog", "To do", "In progress", "Review", "Done"]);
    expect(board.cards.length).toBeGreaterThanOrEqual(15);
    expect(board.cards.some((c) => c.assignees.some((a) => a.id === "usr_misbah"))).toBe(true);
    const card = await api.projects.card("SCR-42");
    expect(card.title).toBe("Export to PDF");
    expect(card.checklistItems.length).toBe(6);
    expect(card.comments[1]?.mentions.map((m) => m.handle)).toEqual(["Farhan"]);
    expect(card.history.length).toBeGreaterThan(3);
  });

  it("returns an empty board in the empty scenario and fails in the error scenario", async () => {
    setMockSettings({ scenario: "empty" });
    const board = await api.projects.board("brd_scriptor");
    expect(board.lanes.length).toBe(5);
    expect(board.cards).toEqual([]);
    expect(await api.projects.list()).toEqual([]);
    setMockSettings({ scenario: "error" });
    await expect(api.projects.board("brd_scriptor")).rejects.toMatchObject({ code: "server_error" });
  });

  it("creates, moves, archives and restores a card, recording history", async () => {
    const created = await api.projects.createCard("brd_scriptor", { laneId: "lane_scriptor_1", title: "Write release notes" });
    expect(created.ref).toBe("SCR-46");
    const moved = await api.projects.moveCard(created.id, { laneId: "lane_scriptor_2", index: 0 });
    expect(moved.laneId).toBe("lane_scriptor_2");
    let board = await api.projects.board("brd_scriptor");
    expect(board.cards.filter((c) => c.laneId === "lane_scriptor_2")[0]?.id).toBe(created.id);

    await api.projects.archiveCard(created.id);
    board = await api.projects.board("brd_scriptor");
    expect(board.cards.some((c) => c.id === created.id)).toBe(false);
    await api.projects.restoreCard(created.id);
    board = await api.projects.board("brd_scriptor");
    expect(board.cards.filter((c) => c.laneId === "lane_scriptor_2")[0]?.id).toBe(created.id);

    const detail = await api.projects.card(created.id);
    expect(detail.history.map((h) => h.kind)).toEqual(["card_restored", "card_archived", "card_moved", "card_created"]);
    expect(detail.history[2]?.summary).toBe("moved this card from To do to In progress");
  });

  it("updates fields and checks dates, assignees and labels", async () => {
    const card = await api.projects.updateCard("SCR-33", { title: "Share by link", dueOn: "2026-11-30", assigneeIds: ["usr_misbah", "usr_karim"], labelIds: ["lbl_scriptor_bug"] });
    expect(card.title).toBe("Share by link");
    expect(card.dueOn).toBe("2026-11-30");
    expect(card.assignees.map((a) => a.id)).toEqual(["usr_misbah", "usr_karim"]);
    expect(card.labels.map((l) => l.name)).toEqual(["Bug"]);
    await expect(api.projects.updateCard("SCR-33", { startOn: "2026-12-05" })).rejects.toMatchObject({ code: "invalid_input" });
    await expect(api.projects.updateCard("SCR-33", { assigneeIds: ["usr_nadia"] })).rejects.toMatchObject({ code: "invalid_input" });
    await expect(api.projects.updateCard("SCR-33", { labelIds: ["lbl_monsoon_data"] })).rejects.toMatchObject({ code: "invalid_input" });
  });

  it("runs the checklist: add, toggle, reorder, remove", async () => {
    let card = await api.projects.addChecklistItem("SCR-33", "Copy link button");
    card = await api.projects.addChecklistItem(card.id, "Expire links after 30 days");
    const [first, second] = card.checklistItems;
    card = await api.projects.updateChecklistItem(card.id, first!.id, { done: true });
    expect(card.checklist).toEqual({ done: 1, total: 2 });
    expect(card.checklistItems[0]?.doneBy?.id).toBe("usr_misbah");
    card = await api.projects.moveChecklistItem(card.id, second!.id, 0);
    expect(card.checklistItems.map((i) => i.id)).toEqual([second!.id, first!.id]);
    card = await api.projects.removeChecklistItem(card.id, first!.id);
    expect(card.checklist).toEqual({ done: 0, total: 1 });
  });

  it("adds comments with mentions and lets only the author edit them", async () => {
    let card = await api.projects.addComment("SCR-42", "Ready for review @Farhan");
    const mine = card.comments.at(-1)!;
    expect(mine.mentions.map((m) => m.id)).toEqual(["usr_farhan"]);
    card = await api.projects.editComment(card.id, mine.id, "Ready for review now @Farhan");
    expect(card.comments.at(-1)?.editedAt).not.toBeNull();
    const farhans = card.comments.find((c) => c.author.id === "usr_farhan")!;
    await expect(api.projects.editComment(card.id, farhans.id, "hijack")).rejects.toMatchObject({ code: "forbidden" });
    await expect(api.projects.addComment(card.id, "   ")).rejects.toMatchObject({ code: "invalid_input" });
  });

  it("records attachments and lists them in the project's files", async () => {
    await api.projects.addAttachment("SCR-33", { name: "share-dialog.png", sizeBytes: 120_000, mimeType: "image/png" });
    const files = await api.projects.files("prj_scriptor");
    expect(files[0]).toMatchObject({ name: "share-dialog.png", cards: [{ ref: "SCR-33" }] });
    await expect(api.projects.addAttachment("SCR-33", { name: "big.zip", sizeBytes: 30 * 1024 * 1024, mimeType: "application/zip" })).rejects.toMatchObject({
      code: "invalid_input",
    });
  });

  it("watches and unwatches", async () => {
    expect((await api.projects.watchCard("SCR-33", true)).watching).toBe(true);
    expect((await api.projects.watchCard("SCR-33", false)).watching).toBe(false);
  });

  it("adds, renames, limits and reorders lanes", async () => {
    const lane = await api.projects.addLane("brd_scriptor", "Blocked");
    let board = await api.projects.board("brd_scriptor");
    expect(board.lanes.map((l) => l.name)).toEqual(["Backlog", "To do", "In progress", "Review", "Blocked", "Done"]);
    await api.projects.updateLane(lane.id, { name: "Waiting", wipLimit: 2 });
    const order = await api.projects.moveLane(lane.id, 0);
    expect(order[0]).toMatchObject({ name: "Waiting", wipLimit: 2 });
    await expect(api.projects.addLane("brd_scriptor", "to do")).rejects.toMatchObject({ code: "conflict" });
    board = await api.projects.board("brd_scriptor");
    expect(board.lanes[0]?.name).toBe("Waiting");
  });
});
