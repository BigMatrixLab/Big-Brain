import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { Meeting, MeetingInput } from "@big-brain/types";
import { createApiClient } from "../client";
import { FIXTURE_NOW, hoursFromNow } from "../mock/fixtures";
import { resetMockSettings, setMockSettings } from "../mock/scenario";
import { resetMockMeetings, setMockMeetingsClock } from "./meetings";
import { resetMockProjects } from "./projects";

// The action-item-to-card mocks (docs/01-product/connected-plan.md, Phase 3) follow the server's rules.
//   Scriptor: Admin Lead usr_farhan, Members usr_misbah and usr_imran. usr_nadia is in Lab only.

const api = createApiClient({ mode: "mock" });
const as = (viewerId: string) => setMockSettings({ viewerId });

beforeEach(() => {
  resetMockMeetings();
  resetMockProjects();
  setMockMeetingsClock(FIXTURE_NOW);
  setMockSettings({ scenario: "normal", delayMs: 0, viewerId: "usr_farhan" });
});
afterEach(() => {
  resetMockSettings();
  setMockMeetingsClock(null);
});

function draft(overrides: Partial<MeetingInput> = {}): MeetingInput {
  return {
    title: "Sprint planning",
    start: hoursFromNow(48),
    end: hoursFromNow(49),
    kind: "online",
    link: "https://meet.google.com/abc-defg-hij",
    projectId: "prj_scriptor",
    inviteeIds: ["usr_misbah", "usr_imran"],
    agenda: "",
    ...overrides,
  };
}

async function meetingWithItems(texts: string[], overrides: Partial<MeetingInput> = {}): Promise<Meeting> {
  const m = await api.meetings.create(draft(overrides));
  for (const [i, text] of texts.entries()) await api.meetings.addActionItem(m.id, { text, assigneeId: i === 0 ? (overrides.inviteeIds?.[0] ?? "usr_misbah") : null, dueDate: i === 0 ? "2026-12-20" : null });
  return api.meetings.get(m.id);
}

describe("make a card from one action item", () => {
  it("makes a card with the assignee, due date and a link to the meeting, and the item shows it", async () => {
    const m = await meetingWithItems(["Fix the export timeout"]);
    const item = m.actionItems[0]!;
    as("usr_misbah");
    const made = await api.meetings.makeCardFromActionItem(m.id, item.id);
    expect(made).toMatchObject({ itemId: item.id, projectId: "prj_scriptor" });
    expect(made.reference).toMatch(/^SCR-\d+$/);
    const card = await api.projects.card(made.cardId);
    expect(card).toMatchObject({ title: "Fix the export timeout", dueOn: "2026-12-20" });
    expect(card.assignees.map((a) => a.id)).toEqual(["usr_misbah"]);
    expect(card.description).toContain("Sprint planning");
    expect(card.description).toContain(`/meetings/view/?id=${encodeURIComponent(m.id)}`);
    const seen = (await api.meetings.get(m.id)).actionItems[0]!;
    expect(seen.card).toEqual({ id: made.cardId, reference: made.reference, projectId: "prj_scriptor" });
  });

  it("gives 409 naming the card when the item was already converted", async () => {
    const m = await meetingWithItems(["Only once"]);
    const made = await api.meetings.makeCardFromActionItem(m.id, m.actionItems[0]!.id);
    await expect(api.meetings.makeCardFromActionItem(m.id, m.actionItems[0]!.id)).rejects.toMatchObject({ code: "conflict", status: 409, message: expect.stringContaining(made.reference) });
  });

  it("refuses a meeting without a project, a removed item and a person outside the project", async () => {
    const town = await api.meetings.create(draft({ projectId: undefined, entityId: null, inviteeIds: ["usr_misbah"] }));
    const stray = await api.meetings.addActionItem(town.id, { text: "No board" });
    await expect(api.meetings.makeCardFromActionItem(town.id, stray.id)).rejects.toMatchObject({ code: "invalid_input", message: "This meeting has no project, so there is no board to add a card to." });
    await expect(api.meetings.makeCardsFromActionItems(town.id)).rejects.toMatchObject({ status: 400 });
    expect((await api.meetings.get(town.id)).permissions.canMakeCards).toBe(false);

    const m = await meetingWithItems(["Gone", "Kept"]);
    await api.meetings.removeActionItem(m.id, m.actionItems[0]!.id);
    await expect(api.meetings.makeCardFromActionItem(m.id, m.actionItems[0]!.id)).rejects.toMatchObject({ status: 404 });
    as("usr_nadia");
    await expect(api.meetings.makeCardFromActionItem(m.id, m.actionItems[1]!.id)).rejects.toMatchObject({ status: 403 });
  });

  it("works for Admins and Superadmins who are not project members, and says so in canMakeCards", async () => {
    const m = await meetingWithItems(["Plan it"], { projectId: "prj_monsoon", inviteeIds: ["usr_ayesha"] });
    as("usr_tanvir");
    expect((await api.meetings.get(m.id)).permissions.canMakeCards).toBe(true);
    expect((await api.meetings.makeCardFromActionItem(m.id, m.actionItems[0]!.id)).reference).toMatch(/^MON/);
  });

  it("leaves off an assignee who is not a member of the project", async () => {
    const m = await api.meetings.create(draft());
    const item = await api.meetings.addActionItem(m.id, { text: "Book the room", assigneeId: "usr_misbah" });
    // Imran stays a member; Misbah is removed from the project, so the item's assignee is no longer a member.
    as("usr_farhan");
    const project = await api.projects.get("prj_scriptor");
    await api.projects.removeMember(project.id, "usr_misbah");
    const made = await api.meetings.makeCardFromActionItem(m.id, item.id);
    expect((await api.projects.card(made.cardId)).assignees).toEqual([]);
  });
});

describe("make cards from all action items", () => {
  it("converts only the items without a card, in order, with sequential references", async () => {
    const m = await meetingWithItems(["Already", "Second", "Third", "Gone"]);
    const [first, second, third, gone] = m.actionItems;
    const done = await api.meetings.makeCardFromActionItem(m.id, first!.id);
    await api.meetings.removeActionItem(m.id, gone!.id);
    const made = await api.meetings.makeCardsFromActionItems(m.id);
    expect(made.map((c) => c.itemId)).toEqual([second!.id, third!.id]);
    const numbers = [done, ...made].map((c) => Number(c.reference.split("-")[1]));
    expect(numbers).toEqual([numbers[0]!, numbers[0]! + 1, numbers[0]! + 2]);
    expect(new Set(made.map((c) => c.cardId)).size).toBe(2);
    expect((await api.meetings.get(m.id)).actionItems.every((i) => i.card)).toBe(true);
    expect(await api.meetings.makeCardsFromActionItems(m.id)).toEqual([]);
  });

  it("makes at most 8 cards in one call, and the rest on the next", async () => {
    const m = await api.meetings.create(draft());
    for (let i = 0; i < 11; i += 1) await api.meetings.addActionItem(m.id, { text: `Item ${i}` });
    expect(await api.meetings.makeCardsFromActionItems(m.id)).toHaveLength(8);
    expect(await api.meetings.makeCardsFromActionItems(m.id)).toHaveLength(3);
  });
});
