import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { Notification } from "@big-brain/types";
import { createApiClient } from "../client";
import { resetMockSettings, setMockSettings } from "../mock/scenario";
import { matchesNotificationFilter, resetMockNotifications } from "./notifications";
import { resetMockProjects } from "./projects";

// The Notifications page: filters, paging and Undo for mark read.

const api = createApiClient({ mode: "mock" });

beforeEach(() => {
  resetMockNotifications();
  setMockSettings({ scenario: "normal", delayMs: 0, viewerId: "usr_misbah" });
});
afterEach(() => resetMockSettings());

async function all(filter: Parameters<typeof api.notifications.page>[0] = {}): Promise<Notification[]> {
  const out: Notification[] = [];
  let cursor: string | null = null;
  do {
    const page = await api.notifications.page({ ...filter, cursor });
    out.push(...page.items);
    cursor = page.nextCursor;
  } while (cursor);
  return out;
}

describe("matchesNotificationFilter", () => {
  it("sorts kinds into the page's filters", () => {
    expect(matchesNotificationFilter({ kind: "mention", readAt: "x" }, "mentions")).toBe(true);
    expect(matchesNotificationFilter({ kind: "comment", readAt: "x" }, "mentions")).toBe(false);
    expect(matchesNotificationFilter({ kind: "expense_paid", readAt: "x" }, "approvals")).toBe(true);
    expect(matchesNotificationFilter({ kind: "logbook_missing", readAt: "x" }, "logbook")).toBe(true);
    expect(matchesNotificationFilter({ kind: "comment", readAt: null }, "unread")).toBe(true);
    expect(matchesNotificationFilter({ kind: "comment", readAt: "x" }, "unread")).toBe(false);
    expect(matchesNotificationFilter({ kind: "comment", readAt: "x" })).toBe(true);
  });
});

describe("notifications.page (mock)", () => {
  it("pages through everything, newest first, with a total", async () => {
    const first = await api.notifications.page({ limit: 10 });
    expect(first.items).toHaveLength(10);
    expect(first.nextCursor).not.toBeNull();
    const everything = await all({ limit: 10 });
    expect(everything).toHaveLength(first.total ?? -1);
    expect(everything.length).toBeGreaterThan(30);
    const times = everything.map((n) => n.createdAt);
    expect([...times].sort().reverse()).toEqual(times);
    expect(new Set(everything.map((n) => n.id)).size).toBe(everything.length);
  });

  it("filters by kind and by unread", async () => {
    const mentions = await all({ filter: "mentions" });
    expect(mentions.length).toBeGreaterThan(1);
    expect(mentions.every((n) => n.kind === "mention")).toBe(true);
    const logbook = await all({ filter: "logbook" });
    expect(logbook.map((n) => n.link)).toEqual(["/logbook/?week=2026-11-08", "/logbook/?week=2026-10-25"]);
    const unread = await all({ filter: "unread" });
    expect(unread.length).toBe(await api.notifications.unreadCount());
  });

  it("shows approval requests to Superadmins only", async () => {
    expect((await all({ filter: "approvals" })).some((n) => n.kind === "expense_submitted")).toBe(false);
    setMockSettings({ viewerId: "usr_tanvir" });
    expect((await all({ filter: "approvals" })).some((n) => n.kind === "expense_submitted")).toBe(true);
  });

  it("has no Log Book reminders for the CEO", async () => {
    setMockSettings({ viewerId: "usr_monir" });
    expect(await all({ filter: "logbook" })).toEqual([]);
  });

  it("rejects a bad limit or cursor", async () => {
    await expect(api.notifications.page({ limit: 0 })).rejects.toMatchObject({ code: "invalid_input" });
    await expect(api.notifications.page({ cursor: "abc" })).rejects.toMatchObject({ code: "invalid_input" });
  });

  it("is empty in the empty scenario", async () => {
    setMockSettings({ scenario: "empty" });
    await expect(api.notifications.page({ filter: "mentions" })).resolves.toEqual({ items: [], nextCursor: null, total: 0 });
  });
});

describe("notifications.markUnread (mock)", () => {
  it("undoes mark all read", async () => {
    const unread = await all({ filter: "unread" });
    await api.notifications.markAllRead();
    await expect(api.notifications.unreadCount()).resolves.toBe(0);
    await api.notifications.markUnread(unread.map((n) => n.id));
    await expect(api.notifications.unreadCount()).resolves.toBe(unread.length);
  });
});

describe("card links (mock)", () => {
  beforeEach(() => resetMockProjects());

  /** The card reference and project id in a notification's board link. */
  function cardLink(link: string | null | undefined): { ref: string; projectId: string } | null {
    if (!link?.includes("card=")) return null;
    const params = new URL(link, "https://big-brain.invalid").searchParams;
    return { ref: params.get("card") ?? "", projectId: params.get("id") ?? "" };
  }

  it("point at real cards on the boards, named as on the board, assigned to the person told", async () => {
    const linked = (await all()).flatMap((n) => {
      const target = cardLink(n.link);
      return target ? [{ n, target }] : [];
    });
    expect(linked.map(({ target }) => target.ref)).toEqual(expect.arrayContaining(["SCR-42", "SCR-38", "SCR-35"]));
    for (const { n, target } of linked) {
      const card = await api.projects.card(target.ref);
      expect(card.projectId).toBe(target.projectId);
      expect(n.title).toContain(`${card.ref} ${card.title}`);
      // "assigned you", "is due" and mentions on a card go to people on that card.
      if (n.kind === "card_assigned" || n.kind === "card_due" || n.kind === "mention") {
        expect(card.assignees.map((a) => a.id)).toContain("usr_misbah");
      }
      if (n.actor) {
        const project = await api.projects.get(card.projectId);
        expect(project.members.map((m) => m.person.id)).toContain(n.actor.id);
      }
    }
  });

  it("only link cards that exist, for a Superadmin too", async () => {
    setMockSettings({ viewerId: "usr_tanvir" });
    for (const n of await all()) {
      const target = cardLink(n.link);
      if (target) await expect(api.projects.card(target.ref)).resolves.toMatchObject({ projectId: target.projectId });
    }
  });
});
