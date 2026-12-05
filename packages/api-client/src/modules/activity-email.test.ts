import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { ACTIVITY_EVENT_KEYS } from "@big-brain/shared";
import { createApiClient } from "../client";
import { resetMockSettings, setMockSettings } from "../mock/scenario";
import { resetMockActivityEmail, setMockEmailsSentToday } from "./activity-email";

const activityEmail = createApiClient({ mode: "mock" }).activityEmail;

beforeEach(() => {
  resetMockActivityEmail();
  setMockSettings({ scenario: "normal", delayMs: 0, viewerId: "usr_tanvir" });
});
afterEach(() => resetMockSettings());

describe("activity email mock: permissions", () => {
  it.each(["usr_farhan", "usr_misbah"])("refuses %s", async (viewerId) => {
    setMockSettings({ viewerId });
    await expect(activityEmail.settings()).rejects.toMatchObject({ code: "forbidden" });
    await expect(activityEmail.update({ changes: [{ event: "people.invite_sent", mode: "off" }] })).rejects.toMatchObject({ code: "forbidden" });
  });
});

describe("activity email mock: settings", () => {
  it("lists every event as Instant, with 42 of 300 sent", async () => {
    const settings = await activityEmail.settings();
    expect(settings.events.map((e) => e.event)).toEqual(ACTIVITY_EVENT_KEYS);
    expect(settings.events.every((e) => e.mode === "instant")).toBe(true);
    expect(settings.budget).toEqual({ sentToday: 42, limit: 300, cutoff: 250, instantPaused: false });
  });

  it("keeps changes and returns the new settings", async () => {
    const after = await activityEmail.update({
      changes: [
        { event: "finance.expense_paid", mode: "daily" },
        { event: "chat.channel_created", mode: "off" },
      ],
    });
    expect(after.events.find((e) => e.event === "finance.expense_paid")?.mode).toBe("daily");
    expect(after.events.find((e) => e.event === "chat.channel_created")?.mode).toBe("off");
    expect(after.events.find((e) => e.event === "people.invite_sent")?.mode).toBe("instant");
    expect((await activityEmail.settings()).events.find((e) => e.event === "finance.expense_paid")?.mode).toBe("daily");
  });

  it("rejects unknown events, unknown modes and empty changes", async () => {
    await expect(activityEmail.update({ changes: [{ event: "chat.message_sent", mode: "off" }] })).rejects.toMatchObject({ code: "invalid_input" });
    await expect(activityEmail.update({ changes: [{ event: "people.invite_sent", mode: "weekly" as never }] })).rejects.toMatchObject({ code: "invalid_input" });
    await expect(activityEmail.update({ changes: [] })).rejects.toMatchObject({ code: "invalid_input" });
  });

  it("pauses Instant from 250 sent", async () => {
    setMockEmailsSentToday(249);
    expect((await activityEmail.settings()).budget.instantPaused).toBe(false);
    setMockEmailsSentToday(250);
    expect((await activityEmail.settings()).budget).toMatchObject({ sentToday: 250, instantPaused: true });
  });
});
