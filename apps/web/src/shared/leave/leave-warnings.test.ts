import { describe, expect, it } from "vitest";
import { leaveWarningLines } from "./leave-warnings";

const nadia = { id: "usr_nadia", name: "Nadia Karim" };
const farhan = { id: "usr_farhan", name: "Farhan Mahmud" };
const jamal = { id: "usr_jamal", name: "Jamal Uddin" };

describe("leaveWarningLines", () => {
  it("writes one line per person on leave, in the order of the people", () => {
    const availability = {
      onLeave: [
        { userId: "usr_farhan", name: "Farhan Mahmud", days: ["2026-12-03"] },
        { userId: "usr_nadia", name: "Nadia Karim", days: ["2026-12-03"] },
      ],
      inactive: [],
    };
    expect(leaveWarningLines(availability, [nadia, farhan], { showLeave: true })).toEqual([
      "Nadia Karim is on leave on Thu 3 Dec 2026.",
      "Farhan Mahmud is on leave on Thu 3 Dec 2026.",
    ]);
  });

  it("lists several days and then the deactivated people", () => {
    const availability = { onLeave: [{ userId: "usr_nadia", name: "Nadia Karim", days: ["2026-12-03", "2026-12-06", "2026-12-07"] }], inactive: ["usr_jamal"] };
    expect(leaveWarningLines(availability, [jamal, nadia], { showLeave: true })).toEqual([
      "Nadia Karim is on leave on Thu 3 Dec 2026, Sun 6 Dec 2026 and Mon 7 Dec 2026.",
      "Jamal Uddin is deactivated.",
    ]);
  });

  it("stays quiet about people it was not asked to warn about and when no day is chosen", () => {
    const availability = { onLeave: [{ userId: "usr_nadia", name: "Nadia Karim", days: ["2026-12-03"] }], inactive: ["usr_jamal"] };
    expect(leaveWarningLines(availability, [farhan], { showLeave: true })).toEqual([]);
    expect(leaveWarningLines(availability, [nadia, jamal], { showLeave: false })).toEqual(["Jamal Uddin is deactivated."]);
  });
});
