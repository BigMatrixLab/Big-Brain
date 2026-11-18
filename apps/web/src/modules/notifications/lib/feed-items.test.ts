import { describe, expect, it } from "vitest";
import { FEED_KIND, feedSentence, filterOptions, parseFilter, unreadIds } from "./feed-items";

const nadia = { id: "usr_nadia", name: "Nadia Karim", role: { id: "r", name: "Research Assistant", color: "#be185d", defaultLevel: "member" as const } };

describe("feedSentence", () => {
  it("splits the actor from the rest of the sentence", () => {
    expect(feedSentence({ title: "Nadia Karim mentioned you in #lab-general", actor: nadia })).toEqual({
      actor: { id: "usr_nadia", name: "Nadia Karim" },
      text: "mentioned you in #lab-general",
    });
  });

  it("keeps the whole sentence when it does not start with the actor", () => {
    expect(feedSentence({ title: "Experience letter issued to you", actor: nadia })).toEqual({ text: "Experience letter issued to you" });
    expect(feedSentence({ title: "Scriptor weekly sync starts at 11:00" })).toEqual({ text: "Scriptor weekly sync starts at 11:00" });
  });
});

describe("FEED_KIND", () => {
  it("gives every API kind a feed icon", () => {
    expect(FEED_KIND.logbook_missing).toBe("log-book");
    expect(FEED_KIND.expense_paid).toBe("payment");
    expect(FEED_KIND.card_due).toBe("deadline");
  });
});

describe("filters", () => {
  it("offers Log Book only to people who log", () => {
    expect(filterOptions(false).map((o) => o.label)).toEqual(["All", "Unread", "Mentions", "Approvals", "Log Book"]);
    expect(filterOptions(true).map((o) => o.id)).not.toContain("logbook");
  });

  it("parses the URL value", () => {
    expect(parseFilter("unread")).toBe("unread");
    expect(parseFilter("nonsense")).toBe("all");
    expect(parseFilter(null)).toBe("all");
    expect(parseFilter("logbook", true)).toBe("all");
  });

  it("collects unread ids", () => {
    expect(unreadIds([{ id: "a", readAt: null }, { id: "b", readAt: "2026-11-18T00:00:00Z" }])).toEqual(["a"]);
  });
});
