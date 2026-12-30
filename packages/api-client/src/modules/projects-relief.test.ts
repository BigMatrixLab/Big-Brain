import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { dhakaDayKey } from "@big-brain/shared";
import { createApiClient } from "../client";
import { resetMockSettings, setMockSettings } from "../mock/scenario";
import { resetMockProjects } from "./projects";

const api = createApiClient({ mode: "mock" }).projects;
const as = (viewerId: string) => setMockSettings({ viewerId, delayMs: 0 });
const REASON = "Two other cards are due the same day.";

beforeEach(() => resetMockProjects());
afterEach(() => resetMockSettings());

describe("relief from a card", () => {
  it("lets an assignee ask, and a manager give the card to someone else", async () => {
    as("usr_farhan");
    await api.updateCard("SCR-43", { dueOn: dhakaDayKey(Date.now() + 5 * 86_400_000) });
    as("usr_misbah");
    expect((await api.card("SCR-43")).relief).toMatchObject({ applies: true, requests: [] });
    await expect(api.askRelief("SCR-43", "busy")).rejects.toMatchObject({ code: "invalid_input" });
    await expect(api.updateCard("SCR-43", { assigneeIds: [] })).rejects.toMatchObject({ code: "conflict" });
    const [request] = (await api.askRelief("SCR-43", REASON)).relief.requests;
    expect(request).toMatchObject({ reason: REASON, canAnswer: false });
    as("usr_karim");
    expect((await api.card("SCR-43")).relief.requests).toEqual([]);
    as("usr_farhan");
    const after = await api.answerRelief("SCR-43", request!.id, { relieve: true, assignTo: "usr_karim" });
    expect(after.assignees.map((a) => a.id)).toEqual(["usr_karim"]);
    expect(after.relief.requests).toEqual([]);
    expect(after.history[0]?.summary).toBe("relieved Misbah Khan and assigned Abdul Karim");
  });

  it("refuses from 24 hours before the due time", async () => {
    as("usr_farhan");
    await api.updateCard("SCR-43", { dueOn: dhakaDayKey(Date.now()) });
    as("usr_misbah");
    await expect(api.askRelief("SCR-43", REASON)).rejects.toThrow("PoNR reached");
  });
});
