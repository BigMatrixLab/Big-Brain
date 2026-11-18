import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { dhakaToUtc } from "@big-brain/shared";
import { createApiClient } from "../client";
import { resetMockSettings, setMockSettings } from "../mock/scenario";
import { mockMissingWeeksFor, resetMockLogBook, setMockLogBookNow } from "./logbook";

// The Log Book mock enforces the plan like the real API: weeks Sunday to Thursday in
// Dhaka, Late after Thursday 23:59, the CEO exempt, own logs for Members,
// everyone's for Admins and Superadmins, and every edit after submission kept.

const api = createApiClient({ mode: "mock" });

/** Wed 18 Nov 2026, 10:30 Dhaka: the fixtures' "now". */
const WEDNESDAY = dhakaToUtc(2026, 11, 18, 10, 30).toISOString();
const THIS_WEEK = "2026-11-15";
const LAST_WEEK = "2026-11-08";

function as(viewerId: string) {
  setMockSettings({ viewerId });
}

beforeEach(() => {
  resetMockLogBook();
  setMockLogBookNow(WEDNESDAY);
  setMockSettings({ scenario: "normal", delayMs: 0, viewerId: "usr_misbah" });
});
afterEach(() => {
  resetMockSettings();
  resetMockLogBook();
});

describe("weeks in Dhaka", () => {
  it("defaults to this week, Sunday to Thursday in Dhaka", async () => {
    const entry = await api.logBook.week();
    expect(entry.weekId).toBe(THIS_WEEK);
    expect(entry.start).toBe("2026-11-14T18:00:00.000Z");
    expect(entry.end).toBe("2026-11-19T17:59:59.999Z");
    expect(entry.status).toBe("draft");
    expect(entry.editable).toBe(true);
  });

  it("moves a mid-week date to its Sunday and refuses future weeks", async () => {
    await expect(api.logBook.week({ weekId: "2026-11-18" })).resolves.toMatchObject({ weekId: THIS_WEEK });
    await expect(api.logBook.week({ weekId: "2026-11-22" })).rejects.toMatchObject({ code: "invalid_input" });
    await expect(api.logBook.week({ weekId: "not-a-week" })).rejects.toMatchObject({ code: "invalid_input" });
  });

  it("refuses weeks before the Log Book started", async () => {
    await expect(api.logBook.week({ weekId: "2026-09-13" })).resolves.toMatchObject({ weekId: "2026-09-13" });
    await expect(api.logBook.week({ weekId: "2026-09-06" })).rejects.toMatchObject({ code: "invalid_input" });
  });

  it("lists the last ten weeks newest first with submitted, late and missing", async () => {
    const weeks = await api.logBook.weeks({ count: 10 });
    expect(weeks).toHaveLength(10);
    expect(weeks[0]!.weekId).toBe(THIS_WEEK);
    const statuses = new Set(weeks.map((w) => w.status));
    expect(statuses).toEqual(new Set(["draft", "submitted", "late", "missing"]));
    expect(weeks.find((w) => w.weekId === "2026-11-01")?.editCount).toBe(2);
  });

  it("keeps a week open until Thursday 23:59 Dhaka, then it is missing", async () => {
    as("usr_imran");
    setMockLogBookNow(dhakaToUtc(2026, 11, 19, 23, 59).toISOString());
    await expect(api.logBook.week()).resolves.toMatchObject({ status: "draft" });
    setMockLogBookNow(dhakaToUtc(2026, 11, 20, 0, 0).toISOString());
    await expect(api.logBook.week({ weekId: THIS_WEEK })).resolves.toMatchObject({ status: "missing" });
  });
});

describe("writing and submitting", () => {
  it("saves drafts, then submits on time", async () => {
    const saved = await api.logBook.saveDraft({
      weekId: THIS_WEEK,
      lines: [
        { id: "a", text: "Fixed the sync queue retry" },
        { id: "b", text: "   " },
      ],
    });
    expect(saved.status).toBe("draft");
    expect(saved.lines.map((l) => l.text)).toEqual(["Fixed the sync queue retry"]);
    expect(saved.lines[0]!.day).toBe("2026-11-18");
    expect(saved.savedAt).toBe(WEDNESDAY);

    const submitted = await api.logBook.submit({ weekId: THIS_WEEK, lines: saved.lines });
    expect(submitted.status).toBe("submitted");
    expect(submitted.submittedAt).toBe(WEDNESDAY);
    expect(submitted.editCount).toBe(0);
  });

  it("will not submit an empty log or submit twice", async () => {
    await expect(api.logBook.submit({ weekId: THIS_WEEK, lines: [{ id: "x", text: "" }] })).rejects.toMatchObject({ code: "invalid_input" });
    await api.logBook.submit({ weekId: THIS_WEEK, lines: [{ id: "x", text: "Wrote tests" }] });
    await expect(api.logBook.submit({ weekId: THIS_WEEK, lines: [{ id: "x", text: "Again" }] })).rejects.toMatchObject({ code: "conflict" });
  });

  it("marks a missed week Late when it is filled in later", async () => {
    const before = await api.logBook.missingWeeks();
    expect(before.map((w) => w.weekId)).toEqual(["2026-10-25", LAST_WEEK]);
    const entry = await api.logBook.week({ weekId: LAST_WEEK });
    expect(entry.status).toBe("missing");

    const late = await api.logBook.submit({ weekId: LAST_WEEK, lines: [...entry.lines, { id: "n", text: "Closed 4 pilot bugs" }] });
    expect(late.status).toBe("late");
    expect((await api.logBook.missingWeeks()).map((w) => w.weekId)).toEqual(["2026-10-25"]);
    expect(mockMissingWeeksFor("usr_misbah").map((w) => w.weekId)).toEqual(["2026-10-25"]);
  });

  it("is Late from Friday 00:00 Dhaka, not from the reminder", async () => {
    as("usr_imran");
    setMockLogBookNow(dhakaToUtc(2026, 11, 20, 0, 1).toISOString());
    const entry = await api.logBook.submit({ weekId: THIS_WEEK, lines: [{ id: "a", text: "Fixed flaky tests" }] });
    expect(entry.status).toBe("late");
  });

  it("keeps every edit after submission in the history", async () => {
    await api.logBook.submit({ weekId: THIS_WEEK, lines: [{ id: "a", text: "Built the picker" }] });
    // Typing within 15 minutes is one version.
    setMockLogBookNow(dhakaToUtc(2026, 11, 18, 11, 0).toISOString());
    await api.logBook.saveDraft({ weekId: THIS_WEEK, lines: [{ id: "a", text: "Built the citation picker" }] });
    setMockLogBookNow(dhakaToUtc(2026, 11, 18, 11, 5).toISOString());
    await api.logBook.saveDraft({ weekId: THIS_WEEK, lines: [{ id: "a", text: "Built the citation picker" }, { id: "b", text: "Fixed paste" }] });
    // After the deadline: a new version, marked as after the deadline. The status stays Submitted.
    setMockLogBookNow(dhakaToUtc(2026, 11, 21, 9, 0).toISOString());
    const entry = await api.logBook.saveDraft({ weekId: THIS_WEEK, lines: [{ id: "b", text: "Fixed paste on Android" }] });
    expect(entry.status).toBe("submitted");
    expect(entry.editCount).toBe(2);

    const history = await api.logBook.history({ weekId: THIS_WEEK });
    expect(history.map((v) => [v.number, v.kind, v.afterDeadline])).toEqual([
      [1, "submitted", false],
      [2, "edited", false],
      [3, "edited", true],
    ]);
    expect(history[1]!.lines).toEqual(["Built the citation picker", "Fixed paste"]);
    expect(history[2]!.by.id).toBe("usr_misbah");
  });

  it("does not record a version when nothing changed", async () => {
    await api.logBook.submit({ weekId: THIS_WEEK, lines: [{ id: "a", text: "Same" }] });
    const entry = await api.logBook.saveDraft({ weekId: THIS_WEEK, lines: [{ id: "a", text: "Same" }] });
    expect(entry.editCount).toBe(0);
  });

  it("suggests lines from the person's done cards", async () => {
    const suggestions = await api.logBook.importFromCards({ weekId: THIS_WEEK });
    expect(suggestions.length).toBeGreaterThan(0);
    expect(suggestions.every((s) => ["Scriptor", "Ledger Mobile"].includes(s.projectName))).toBe(true);
  });
});

describe("the CEO is exempt", () => {
  beforeEach(() => as("usr_monir"));

  it("shows an exempt week and no missing weeks", async () => {
    const entry = await api.logBook.week();
    expect(entry.status).toBe("exempt");
    expect(entry.editable).toBe(false);
    await expect(api.logBook.missingWeeks()).resolves.toEqual([]);
    await expect(api.logBook.weeks({ count: 10 })).resolves.toEqual([]);
  });

  it("cannot write a log", async () => {
    await expect(api.logBook.saveDraft({ weekId: THIS_WEEK, lines: [{ id: "a", text: "x" }] })).rejects.toMatchObject({ code: "forbidden" });
    await expect(api.logBook.submit({ weekId: THIS_WEEK, lines: [{ id: "a", text: "x" }] })).rejects.toMatchObject({ code: "forbidden" });
  });

  it("is left out of the grid, which the CEO may read as a Superadmin", async () => {
    const team = await api.logBook.team({ weeks: 6 });
    expect(team.rows.some((r) => r.person.id === "usr_monir")).toBe(false);
  });
});

describe("who may read what", () => {
  it("lets a Member read only their own log", async () => {
    await expect(api.logBook.week({ personId: "usr_misbah" })).resolves.toMatchObject({ editable: true });
    await expect(api.logBook.week({ personId: "usr_nadia" })).rejects.toMatchObject({ code: "forbidden" });
    await expect(api.logBook.weeks({ personId: "usr_nadia", count: 6 })).rejects.toMatchObject({ code: "forbidden" });
    await expect(api.logBook.history({ personId: "usr_nadia", weekId: LAST_WEEK })).rejects.toMatchObject({ code: "forbidden" });
    await expect(api.logBook.team({ weeks: 6 })).rejects.toMatchObject({ code: "forbidden" });
  });

  it("refuses other people's logs to Members in the empty scenario too", async () => {
    setMockSettings({ scenario: "empty" });
    await expect(api.logBook.week({ personId: "usr_nadia" })).rejects.toMatchObject({ code: "forbidden" });
  });

  it("lets Admins and Superadmins read everyone's, read-only", async () => {
    for (const id of ["usr_farhan", "usr_tanvir"]) {
      as(id);
      const entry = await api.logBook.week({ personId: "usr_nadia", weekId: "2026-10-18" });
      expect(entry.person.name).toBe("Nadia Karim");
      expect(entry.status).toBe("late");
      expect(entry.editable).toBe(false);
      await expect(api.logBook.history({ personId: "usr_nadia", weekId: "2026-10-18" })).resolves.toHaveLength(2);
    }
  });

  it("never lets anyone write someone else's log", async () => {
    as("usr_tanvir");
    const entry = await api.logBook.saveDraft({ weekId: THIS_WEEK, lines: [{ id: "a", text: "Mine" }] });
    expect(entry.person.id).toBe("usr_tanvir");
  });

  it("builds the grid for Admins, filtered by entity", async () => {
    as("usr_farhan");
    const team = await api.logBook.team({ weeks: 10 });
    expect(team.weeks).toHaveLength(10);
    expect(team.weeks.at(-1)!.weekId).toBe(THIS_WEEK);
    const misbah = team.rows.find((r) => r.person.id === "usr_misbah")!;
    expect(misbah.states["2026-10-25"]).toBe("missing");
    expect(misbah.states[THIS_WEEK]).toBe("open");
    expect(misbah.missingCount).toBe(2);
    expect(misbah.oldestMissingWeekId).toBe("2026-10-25");
    expect(team.summary).toMatchObject({ submittedThisWeek: 2, lateThisWeek: 2, peopleMissing: 4, weeksMissing: 6 });

    const lab = await api.logBook.team({ weeks: 6, entity: "lab" });
    expect(lab.weeks).toHaveLength(6);
    expect(lab.rows.every((r) => r.person.entityIds.includes("lab"))).toBe(true);
  });

  it("lets only Superadmins send reminders", async () => {
    as("usr_farhan");
    await expect(api.logBook.remind()).rejects.toMatchObject({ code: "forbidden" });
    as("usr_tanvir");
    await expect(api.logBook.remind()).resolves.toEqual({ sent: 4 });
    await expect(api.logBook.remind({ entity: "lab" })).resolves.toEqual({ sent: 2 });
  });
});

describe("scenarios", () => {
  it("returns empty lists and a blank week in the empty scenario", async () => {
    setMockSettings({ scenario: "empty" });
    await expect(api.logBook.weeks({ count: 10 })).resolves.toEqual([]);
    await expect(api.logBook.week()).resolves.toMatchObject({ lines: [], status: "draft" });
    as("usr_farhan");
    await expect(api.logBook.team({ weeks: 6 })).resolves.toMatchObject({ rows: [] });
  });

  it("fails every call in the error scenario", async () => {
    setMockSettings({ scenario: "error" });
    await expect(api.logBook.week()).rejects.toMatchObject({ code: "server_error" });
    await expect(api.logBook.saveDraft({ weekId: THIS_WEEK, lines: [] })).rejects.toMatchObject({ code: "server_error" });
  });
});

describe("http paths", () => {
  it("calls the documented endpoints", async () => {
    const seen: string[] = [];
    const fakeFetch = (async (url: URL, init: RequestInit) => {
      seen.push(`${init.method} ${url.pathname}${url.search}`);
      return new Response(JSON.stringify({}), { status: 200 });
    }) as unknown as typeof fetch;
    const http = createApiClient({ mode: "http", baseUrl: "https://api.example.test", fetch: fakeFetch });
    await http.logBook.week();
    await http.logBook.week({ weekId: LAST_WEEK, personId: "usr_nadia" });
    await http.logBook.submit({ weekId: LAST_WEEK, lines: [] });
    await http.logBook.team({ weeks: 6, entity: "lab" });
    await http.logBook.importFromCards({ weekId: THIS_WEEK });
    expect(seen).toEqual([
      "GET /v1/me/logbook/current",
      "GET /v1/users/usr_nadia/logbook/2026-11-08",
      "PUT /v1/me/logbook/2026-11-08",
      "GET /v1/logbook/grid?entity=lab&weeks=6",
      "GET /v1/me/logbook/2026-11-15/suggestions",
    ]);
  });
});
