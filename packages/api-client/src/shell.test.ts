import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createApiClient } from "./client";
import { resetMockSettings, setMockSettings } from "./mock/scenario";
import { resetMockNotifications } from "./modules/notifications";

// The calls the app shell makes: notifications, unread counts, missing Log Book weeks.

const api = createApiClient({ mode: "mock" });

beforeEach(() => {
  resetMockNotifications();
  setMockSettings({ scenario: "normal", delayMs: 0, viewerId: "usr_misbah" });
});
afterEach(() => resetMockSettings());

describe("notifications (mock)", () => {
  it("lists the viewer's notifications newest first, with some unread", async () => {
    const items = await api.notifications.list();
    expect(items.length).toBeGreaterThanOrEqual(10);
    const times = items.map((n) => n.createdAt);
    expect([...times].sort().reverse()).toEqual(times);
    expect(items.some((n) => n.readAt === null)).toBe(true);
    expect(items.some((n) => n.readAt !== null)).toBe(true);
  });

  it("shows expense requests waiting for approval to Superadmins only", async () => {
    expect((await api.notifications.list()).some((n) => n.kind === "expense_submitted")).toBe(false);
    setMockSettings({ viewerId: "usr_tanvir" });
    expect((await api.notifications.list()).some((n) => n.kind === "expense_submitted")).toBe(true);
  });

  it("filters to unread and counts them", async () => {
    const unread = await api.notifications.list({ unreadOnly: true });
    expect(unread.every((n) => n.readAt === null)).toBe(true);
    await expect(api.notifications.unreadCount()).resolves.toBe(unread.length);
  });

  it("marks some, then all, as read", async () => {
    const [first, ...rest] = await api.notifications.list({ unreadOnly: true });
    await api.notifications.markRead([first!.id]);
    await expect(api.notifications.unreadCount()).resolves.toBe(rest.length);
    await api.notifications.markAllRead();
    await expect(api.notifications.unreadCount()).resolves.toBe(0);
  });

  it("keeps read state per viewer", async () => {
    await api.notifications.markAllRead();
    setMockSettings({ viewerId: "usr_farhan" });
    await expect(api.notifications.unreadCount()).resolves.toBeGreaterThan(0);
  });

  it("returns nothing in the empty scenario", async () => {
    setMockSettings({ scenario: "empty" });
    await expect(api.notifications.list()).resolves.toEqual([]);
    await expect(api.notifications.unreadCount()).resolves.toBe(0);
  });
});

describe("Log Book missing weeks (mock)", () => {
  it("returns past Sunday to Thursday weeks, oldest first", async () => {
    const weeks = await api.logBook.missingWeeks();
    expect(weeks.map((w) => w.weekId)).toEqual(["2026-10-25", "2026-11-08"]);
    expect(weeks[0]!.start).toBe("2026-10-24T18:00:00.000Z");
    expect(weeks[0]!.end).toBe("2026-10-29T17:59:59.999Z");
  });

  it("is always empty for people exempt from the Log Book", async () => {
    setMockSettings({ viewerId: "usr_monir" });
    await expect(api.logBook.missingWeeks()).resolves.toEqual([]);
  });
});

describe("chat unread count (mock)", () => {
  it("is a number, zero when empty", async () => {
    await expect(api.chat.unreadCount()).resolves.toBeGreaterThan(0);
    setMockSettings({ scenario: "empty" });
    await expect(api.chat.unreadCount()).resolves.toBe(0);
  });
});

describe("http paths", () => {
  it("unwraps counts", async () => {
    const seen: string[] = [];
    const fakeFetch = (async (url: URL) => {
      seen.push(url.pathname + url.search);
      return new Response(JSON.stringify({ count: 3 }), { status: 200 });
    }) as unknown as typeof fetch;
    const http = createApiClient({ mode: "http", baseUrl: "https://api.example.test", fetch: fakeFetch });
    await expect(http.notifications.unreadCount()).resolves.toBe(3);
    await expect(http.chat.unreadCount()).resolves.toBe(3);
    expect(seen).toEqual(["/v1/me/notifications/unread-count", "/v1/conversations/unread-count"]);
  });
});
