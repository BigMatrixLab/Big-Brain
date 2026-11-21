import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createApiClient } from "../client";
import { resetMockSettings, setMockSettings } from "../mock/scenario";
import { googleCalendarAddUrl, resetMockCalendar } from "./calendar";

const api = createApiClient({ mode: "mock" });

beforeEach(() => {
  resetMockCalendar();
  setMockSettings({ scenario: "normal", delayMs: 0, viewerId: "usr_misbah" });
});
afterEach(() => {
  resetMockSettings();
  resetMockCalendar();
});

describe("calendar mock", () => {
  it("starts with the plan's defaults and no link", async () => {
    const s = await api.calendar.settings();
    expect(s.items).toEqual({ meetings: true, cardDeadlines: true, logbook: true, ledProjects: false });
    expect(s.link.active).toBe(false);
    expect(s.google.available).toBe(false);
  });

  it("creates a link once and a reset gives a different one", async () => {
    const first = await api.calendar.createLink();
    expect(first.url).toMatch(/\/api\/v1\/calendar\/[A-Za-z0-9_-]{43}\.ics$/);
    expect(first.googleUrl).toBe(googleCalendarAddUrl(first.webcalUrl));
    expect((await api.calendar.settings()).link.active).toBe(true);
    const second = await api.calendar.createLink();
    expect(second.url).not.toBe(first.url);
  });

  it("keeps switches per person", async () => {
    await api.calendar.update({ ledProjects: true });
    expect((await api.calendar.settings()).items.ledProjects).toBe(true);
    setMockSettings({ viewerId: "usr_nadia" });
    expect((await api.calendar.settings()).items.ledProjects).toBe(false);
  });

  it("refuses Google connect while it is not set up", async () => {
    await expect(api.calendar.connectGoogle()).rejects.toMatchObject({ code: "conflict" });
  });
});
