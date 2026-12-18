import { describe, expect, it } from "vitest";
import type { FundOpportunity } from "@big-brain/types";
import { byLane, defaultDates, laneTotal, opportunityDraft, opportunityInput, summarize, validateOpportunity } from "./tracker-view";

const card = (id: string, stage: FundOpportunity["stage"], amount: number, extra: Partial<FundOpportunity> = {}): FundOpportunity => ({
  id,
  title: id,
  funder: "Funder",
  type: "grant",
  entityId: "lab",
  amountPoisha: amount,
  currency: "BDT",
  closesOn: null,
  link: null,
  owner: null,
  assignees: [],
  project: null,
  notes: null,
  stage,
  position: 1000,
  appliedOn: null,
  decidedAt: null,
  rejectionReason: null,
  fund: null,
  createdAt: "2026-09-01T00:00:00Z",
  ...extra,
});

describe("fund tracker board", () => {
  const cards = [
    card("a", "found", 10_00_000_00, { closesOn: "2026-12-01", position: 2000 }),
    card("b", "found", 5_00_000_00, { closesOn: "2026-11-25", position: 1000 }),
    card("c", "applied", 20_00_000_00),
    card("d", "approved", 10_00_000_00, { decidedAt: "2026-03-01T00:00:00Z" }),
    card("e", "approved", 1_00_000_00, { decidedAt: "2025-12-01T00:00:00Z" }),
    card("f", "rejected", 2_00_000_00),
  ];

  it("groups cards by lane in position order and totals each lane", () => {
    const lanes = byLane(cards);
    expect(lanes.found.map((c) => c.id)).toEqual(["b", "a"]);
    expect(lanes.applying).toEqual([]);
    expect(laneTotal(lanes.found)).toMatch(/15/);
    expect(laneTotal([])).toBe("");
  });

  it("sums the pipeline, this year's approvals, the success rate and the next deadline", () => {
    const s = summarize(cards, "2026-11-23");
    expect(s).toMatchObject({ pipelineTotals: [["BDT", 35_00_000_00]], pipelineCount: 3, approvedTotals: [["BDT", 10_00_000_00]], approvedCount: 1, successPct: 67, decided: 3 });
    expect(s.next).toEqual({ title: "b", closesOn: "2026-11-25" });
  });

  it("keeps each currency apart: totals are per currency and nothing is converted", () => {
    const mixed = [card("a", "found", 10_00_000_00), card("b", "found", 5_000_00, { currency: "USD" }), card("c", "applying", 2_000_00, { currency: "USD" })];
    expect(summarize(mixed, "2026-11-23").pipelineTotals).toEqual([["BDT", 10_00_000_00], ["USD", 7_000_00]]);
    expect(laneTotal(mixed)).toMatch(/৳.*\+ \$7/);
  });

  it("validates the card form and builds the API body", () => {
    const draft = opportunityDraft(null, "usr_tanvir");
    expect(draft.ownerId).toBe("usr_tanvir");
    expect(Object.keys(validateOpportunity(draft)).sort()).toEqual(["amountPoisha", "funder", "title"]);
    expect(validateOpportunity({ ...draft, title: "Call", funder: "F", amountPoisha: 0, link: "example.org" }).link).toMatch(/https/);
    expect(opportunityInput({ ...draft, title: " Call ", funder: "F", amountPoisha: 100, closesOn: "", link: " " })).toMatchObject({ title: "Call", closesOn: null, link: null, currency: "BDT" });
    expect(opportunityInput({ ...draft, title: "Call", funder: "F", amountPoisha: 100, currency: "USD" }).currency).toBe("USD");
  });

  it("starts an approved fund as a one-year project", () => {
    expect(defaultDates("2026-11-23")).toEqual({ startsOn: "2026-11-23", endsOn: "2027-11-22" });
  });
});
