import { describe, expect, it } from "vitest";
import type { ApprovalItem, HomeApprovals } from "@big-brain/types";
import type { ExpenseItem } from "./approval-format";
import { deadlineLabel, leaveMeta, withoutItem } from "./approval-format";

const requester = { id: "usr_nadia", name: "Nadia Karim", role: { id: "r", name: "Research Assistant", color: "#0e7490", defaultLevel: "member" as const } };
const expense: ExpenseItem = { kind: "expense", id: "exp_1", reference: "EXP-0001", purpose: "Bus fares", amountPoisha: 2_640_00, requester, submittedAt: "2026-11-12T10:00:00.000Z", entityId: "lab" };
const leave: ApprovalItem = { kind: "leave", id: "lvr_1", requester, typeName: "Casual leave", from: "2026-12-03", to: "2026-12-03", days: 1, submittedAt: "2026-11-13T10:00:00.000Z" };
const call: ApprovalItem = { kind: "fund_deadline", id: "opp_1", title: "Innovation fund", funder: "Programme", closesOn: "2026-12-05" };
const inbox: HomeApprovals = { count: 6, expenseCount: 3, totalPoisha: 10_000_00, waiting: [expense], items: [expense, leave, call] };

describe("approval format", () => {
  it("describes leave with its range and days", () => {
    expect(leaveMeta({ typeName: "Casual leave", from: "2026-12-03", to: "2026-12-03", days: 1 })).toBe("Casual leave, Thu 3 Dec, 1 day");
    expect(leaveMeta({ typeName: "Sick leave", from: "2026-12-06", to: "2026-12-08", days: 3 })).toBe("Sick leave, Sun 6 Dec to Tue 8 Dec, 3 days");
    expect(leaveMeta({ typeName: "Casual leave", from: "2026-12-06", to: "2026-12-06", days: 0.5 })).toBe("Casual leave, Sun 6 Dec, 0.5 days");
  });

  it("words a deadline by how far away it is", () => {
    expect(deadlineLabel("2026-12-02", "2026-12-02")).toBe("Closes today");
    expect(deadlineLabel("2026-12-03", "2026-12-02")).toBe("Closes tomorrow");
    expect(deadlineLabel("2026-12-05", "2026-12-02")).toBe("Closes in 3 days, Sat 5 Dec");
  });

  it("takes a decided expense request out of the list and the totals", () => {
    const next = withoutItem(inbox, expense);
    expect(next.items.map((i) => i.id)).toEqual(["lvr_1", "opp_1"]);
    expect(next).toMatchObject({ count: 5, expenseCount: 2, totalPoisha: 10_000_00 - 2_640_00, waiting: [] });
  });

  it("takes a decided leave request out and leaves the expense numbers alone", () => {
    const next = withoutItem(inbox, leave);
    expect(next.items.map((i) => i.id)).toEqual(["exp_1", "opp_1"]);
    expect(next).toMatchObject({ count: 5, expenseCount: 3, totalPoisha: 10_000_00 });
  });

  it("ignores a row that is not in the list", () => {
    expect(withoutItem(inbox, { ...leave, id: "lvr_other" })).toBe(inbox);
  });
});
