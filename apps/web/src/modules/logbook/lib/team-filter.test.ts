import { describe, expect, it } from "vitest";
import { matchesTeamFilter, NO_TEAM_FILTER, parseTeamFilter } from "./team-filter";

const params = (query: string) => new URLSearchParams(query);

describe("parseTeamFilter", () => {
  it("reads a week and a status", () => {
    expect(parseTeamFilter(params("week=2026-11-15&status=missing"))).toEqual({ week: "2026-11-15", status: "missing" });
  });

  it("defaults the week to the current one", () => {
    expect(parseTeamFilter(params("status=submitted"))).toEqual({ week: "", status: "submitted" });
  });

  it("drops a malformed week but keeps the status", () => {
    expect(parseTeamFilter(params("week=next&status=late"))).toEqual({ week: "", status: "late" });
  });

  it("ignores an unknown or absent status", () => {
    expect(parseTeamFilter(params("week=2026-11-15"))).toEqual(NO_TEAM_FILTER);
    expect(parseTeamFilter(params("status=exempt"))).toEqual(NO_TEAM_FILTER);
  });
});

describe("matchesTeamFilter", () => {
  const row = { states: { "2026-11-08": "missing", "2026-11-15": "submitted" } } as const;

  it("matches the state in the filter's week", () => {
    expect(matchesTeamFilter(row, { week: "2026-11-15", status: "submitted" }, "2026-11-15")).toBe(true);
    expect(matchesTeamFilter(row, { week: "2026-11-08", status: "submitted" }, "2026-11-15")).toBe(false);
  });

  it("falls back to the current week", () => {
    expect(matchesTeamFilter(row, { week: "", status: "submitted" }, "2026-11-15")).toBe(true);
  });

  it("passes everyone without a status", () => {
    expect(matchesTeamFilter(row, NO_TEAM_FILTER, "2026-11-15")).toBe(true);
  });
});
