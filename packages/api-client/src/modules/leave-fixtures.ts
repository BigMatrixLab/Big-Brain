import type { EntityId, LeaveCountMode, LeaveStatus } from "@big-brain/types";

/*
 * Leave demo data, shared by the mock API and the API seed (apps/api/src/modules/leave/seed.ts),
 * so the app looks the same on both. Days are anchored to the fixtures' "now" (Wed 18 Nov 2026).
 */

export interface LeaveTypeFixture {
  id: string;
  name: string;
  code: string;
  yearlyHalfDays: number | null;
  counts: LeaveCountMode;
  needsEligibility: boolean;
  requiresNoteOverDays: number | null;
  position: number;
}

/** The five types from the plan (Bangladesh Labour Act as the starting point). 1 day = 2 half days. */
export const LEAVE_TYPE_FIXTURES: LeaveTypeFixture[] = [
  { id: "lvt_casual", name: "Casual", code: "casual", yearlyHalfDays: 20, counts: "working_days", needsEligibility: false, requiresNoteOverDays: null, position: 1 },
  { id: "lvt_sick", name: "Sick", code: "sick", yearlyHalfDays: 28, counts: "working_days", needsEligibility: false, requiresNoteOverDays: 2, position: 2 },
  { id: "lvt_annual", name: "Annual", code: "annual", yearlyHalfDays: 30, counts: "working_days", needsEligibility: false, requiresNoteOverDays: null, position: 3 },
  { id: "lvt_maternity", name: "Maternity", code: "maternity", yearlyHalfDays: 224, counts: "calendar_days", needsEligibility: true, requiresNoteOverDays: null, position: 4 },
  { id: "lvt_unpaid", name: "Unpaid", code: "unpaid", yearlyHalfDays: null, counts: "working_days", needsEligibility: false, requiresNoteOverDays: null, position: 5 },
];

export interface HolidayFixture {
  id: string;
  day: string;
  name: string;
  entityScope: EntityId | null;
}

/*
 * SAMPLE data, not an official calendar: fixed-date Bangladesh public holidays plus rough dates
 * for the moon-based ones. A Superadmin edits the list under Leave, Settings.
 */
const SAMPLE_HOLIDAYS: Array<[day: string, name: string]> = [
  ["2026-02-21", "International Mother Language Day"],
  ["2026-03-20", "Eid ul-Fitr (sample date)"],
  ["2026-03-26", "Independence Day"],
  ["2026-04-14", "Bengali New Year"],
  ["2026-05-01", "May Day"],
  ["2026-05-27", "Eid ul-Adha (sample date)"],
  ["2026-06-26", "Ashura (sample date)"],
  ["2026-08-26", "Eid-e-Miladunnabi (sample date)"],
  ["2026-09-04", "Janmashtami (sample date)"],
  ["2026-10-20", "Durga Puja, Bijoya Dashami (sample date)"],
  ["2026-12-16", "Victory Day"],
  ["2026-12-25", "Christmas Day"],
  ["2027-02-21", "International Mother Language Day"],
  ["2027-03-10", "Eid ul-Fitr (sample date)"],
  ["2027-03-26", "Independence Day"],
  ["2027-04-14", "Bengali New Year"],
  ["2027-05-01", "May Day"],
  ["2027-05-17", "Eid ul-Adha (sample date)"],
  ["2027-06-15", "Ashura (sample date)"],
  ["2027-08-16", "Eid-e-Miladunnabi (sample date)"],
  ["2027-08-25", "Janmashtami (sample date)"],
  ["2027-10-09", "Durga Puja, Bijoya Dashami (sample date)"],
  ["2027-12-16", "Victory Day"],
  ["2027-12-25", "Christmas Day"],
];

export const HOLIDAY_FIXTURES: HolidayFixture[] = SAMPLE_HOLIDAYS.map(([day, name]) => ({ id: `hol_${day.replaceAll("-", "")}`, day, name, entityScope: null }));

export interface LeaveRequestFixture {
  id: string;
  userId: string;
  typeId: string;
  startOn: string;
  endOn: string;
  part: "full" | "am" | "pm";
  halfDays: number;
  reason: string;
  status: LeaveStatus;
  decidedBy: string | null;
  /** UTC ISO. */
  decidedAt: string | null;
  decisionNote: string | null;
  createdAt: string;
}

/** Four demo requests: one pending, one approved this week, one declined, one approved next month. */
export const LEAVE_REQUEST_FIXTURES: LeaveRequestFixture[] = [
  {
    id: "lvr_nadia_pending",
    userId: "usr_nadia",
    typeId: "lvt_casual",
    startOn: "2026-11-23",
    endOn: "2026-11-24",
    part: "full",
    halfDays: 4,
    reason: "Family wedding out of town.",
    status: "pending",
    decidedBy: null,
    decidedAt: null,
    decisionNote: null,
    createdAt: "2026-11-17T05:00:00.000Z",
  },
  {
    id: "lvr_tahmina_this_week",
    userId: "usr_tahmina",
    typeId: "lvt_annual",
    startOn: "2026-11-17",
    endOn: "2026-11-19",
    part: "full",
    halfDays: 6,
    reason: "Short trip home.",
    status: "approved",
    decidedBy: "usr_tanvir",
    decidedAt: "2026-11-10T06:00:00.000Z",
    decisionNote: null,
    createdAt: "2026-11-09T05:00:00.000Z",
  },
  {
    id: "lvr_misbah_declined",
    userId: "usr_misbah",
    typeId: "lvt_casual",
    startOn: "2026-11-29",
    endOn: "2026-11-29",
    part: "full",
    halfDays: 2,
    reason: "Personal errand.",
    status: "declined",
    decidedBy: "usr_tanvir",
    decidedAt: "2026-11-16T07:00:00.000Z",
    decisionNote: "Release day for Scriptor. Please pick another day.",
    createdAt: "2026-11-15T05:00:00.000Z",
  },
  {
    // Wed 16 Dec is Victory Day, so Mon 14 to Thu 17 Dec uses 3 working days.
    id: "lvr_farhan_next_month",
    userId: "usr_farhan",
    typeId: "lvt_annual",
    startOn: "2026-12-14",
    endOn: "2026-12-17",
    part: "full",
    halfDays: 6,
    reason: "Year-end break.",
    status: "approved",
    decidedBy: "usr_monir",
    decidedAt: "2026-11-12T06:00:00.000Z",
    decisionNote: null,
    createdAt: "2026-11-11T05:00:00.000Z",
  },
];
