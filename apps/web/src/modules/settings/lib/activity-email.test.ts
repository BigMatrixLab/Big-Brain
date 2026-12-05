import { describe, expect, it } from "vitest";
import { ACTIVITY_EVENT_KEYS } from "@big-brain/shared";
import type { ActivityEmailSettings } from "@big-brain/types";
import { applyChanges, budgetLine, changesForGroup, groupRows, modeName, revertChanges } from "./activity-email";

const settings: ActivityEmailSettings = {
  events: ACTIVITY_EVENT_KEYS.map((event) => ({ event, mode: "instant" as const })),
  budget: { sentToday: 42, limit: 300, cutoff: 250, instantPaused: false },
};

describe("activity email helpers", () => {
  it("groups every event once, in catalog order", () => {
    const groups = groupRows(settings);
    expect(groups.map((g) => g.id)[0]).toBe("people");
    expect(groups.flatMap((g) => g.rows.map((r) => r.event)).sort()).toEqual([...ACTIVITY_EVENT_KEYS].sort());
  });

  it("writes the budget line", () => {
    expect(budgetLine(settings.budget)).toBe("42 of 300 emails sent today.");
  });

  it("changes a whole group, skipping events already there", () => {
    const afterOne = applyChanges(settings, [{ event: "chat.channel_created", mode: "off" }]);
    const chat = groupRows(afterOne).find((g) => g.id === "chat");
    expect(chat && changesForGroup(chat, "off")).toEqual([{ event: "chat.channel_archived", mode: "off" }]);
    expect(chat && changesForGroup(chat, "daily")).toHaveLength(2);
  });

  it("reverts to the earlier modes", () => {
    const changes = [{ event: "finance.expense_paid", mode: "off" as const }];
    expect(revertChanges(settings, changes)).toEqual([{ event: "finance.expense_paid", mode: "instant" }]);
    expect(applyChanges(applyChanges(settings, changes), revertChanges(settings, changes))).toEqual(settings);
  });

  it("names modes without the clock", () => {
    expect(modeName("daily")).toBe("Daily digest");
  });
});
