import type { HolidayInput, LeavePersonSettings } from "@big-brain/types";
import { isDayKey, leaveYearOf } from "@big-brain/shared";
import { people, personRef } from "../mock/fixtures";
import { conflict, invalid, mockList, mockRead, mockWrite, newId, nowIso, notFound, requireLevel, viewer } from "../mock/transport";
import { balancesFor, isSuperadmin, MOCK_TODAY, ONLY, state, typeOf } from "./leave-mock";
import type { LeaveApi } from "./leave";

type Settings = Pick<LeaveApi, "listTypes" | "createType" | "updateType" | "listHolidays" | "createHoliday" | "updateHoliday" | "deleteHoliday" | "person" | "adjust" | "setEligibility">;

const thisYear = () => leaveYearOf(MOCK_TODAY);

function settingsOf(userId: string, year: number): LeavePersonSettings {
  const s = state();
  return {
    person: personRef(userId),
    year,
    balances: balancesFor(userId, year, true),
    eligibleTypeIds: s.types.filter((t) => s.eligibility.has(`${userId}:${t.id}`)).map((t) => t.id),
    adjustments: s.adjustments.filter((a) => a.userId === userId && a.year === year).map(({ userId: _user, ...a }) => a).reverse(),
  };
}

function activePerson(id: string): void {
  if (!people.some((p) => p.id === id && p.status === "active")) invalid("Pick the person from the people list.", { userId: "not_found" });
}

function checkHoliday(input: HolidayInput): void {
  if (!isDayKey(input.day)) invalid("Use a date like 2026-11-20.", { day: "format" });
  const name = input.name?.trim() ?? "";
  if (name.length < 2) invalid("Enter the holiday name.", { name: "min" });
  if (name.length > 80) invalid("Keep the name under 80 characters.", { name: "max" });
}

/** Leave settings in the mock: types, holidays, adjustments, eligibility. Same rules as routes-admin.ts. */
export function mockLeaveSettings(): Settings {
  return {
    listTypes: () =>
      mockList(
        () => {
          const s = state();
          if (isSuperadmin()) return s.types;
          return s.types.filter((t) => !t.retired && (!t.needsEligibility || s.eligibility.has(`${viewer().id}:${t.id}`)));
        },
        () => [],
      ),
    createType: (input) =>
      mockWrite(() => {
        requireLevel("superadmin", ONLY);
        const s = state();
        const name = input.name.trim();
        const code = input.code.trim().toLowerCase();
        if (name.length < 2 || name.length > 40) invalid("Enter a name of 2 to 40 characters.", { name: "length" });
        if (!/^[a-z][a-z_]{1,19}$/.test(code)) invalid("Use 2 to 20 lowercase letters or underscores, like study.", { code: "format" });
        if (s.types.some((t) => t.code === code)) conflict("A leave type with that code already exists. Pick another code.");
        const type = { id: newId("lvt"), name, code, yearlyHalfDays: input.yearlyHalfDays, counts: input.counts, needsEligibility: input.needsEligibility, requiresNoteOverDays: input.requiresNoteOverDays, position: Math.max(0, ...s.types.map((t) => t.position)) + 1, retired: false };
        s.types.push(type);
        return type;
      }),
    updateType: (id, input) =>
      mockWrite(() => {
        requireLevel("superadmin", ONLY);
        const type = typeOf(id) ?? notFound("That leave type");
        if (input.name !== undefined) {
          const name = input.name.trim();
          if (name.length < 2 || name.length > 40) invalid("Enter a name of 2 to 40 characters.", { name: "length" });
          type.name = name;
        }
        if (input.yearlyHalfDays !== undefined) type.yearlyHalfDays = input.yearlyHalfDays;
        if (input.counts !== undefined) type.counts = input.counts;
        if (input.needsEligibility !== undefined) type.needsEligibility = input.needsEligibility;
        if (input.requiresNoteOverDays !== undefined) type.requiresNoteOverDays = input.requiresNoteOverDays;
        if (input.retired !== undefined) type.retired = input.retired;
        if (input.position !== undefined) type.position = input.position;
        return type;
      }),
    listHolidays: (year = thisYear()) =>
      mockList(
        () => state().holidays.filter((h) => h.day.startsWith(String(year))).sort((a, b) => a.day.localeCompare(b.day)),
        () => [],
      ),
    createHoliday: (input) =>
      mockWrite(() => {
        requireLevel("superadmin", ONLY);
        checkHoliday(input);
        const holiday = { id: newId("hol"), day: input.day, name: input.name.trim(), entityId: input.entityId ?? null };
        state().holidays.push(holiday);
        return holiday;
      }),
    updateHoliday: (id, input) =>
      mockWrite(() => {
        requireLevel("superadmin", ONLY);
        const holiday = state().holidays.find((h) => h.id === id) ?? notFound("That holiday");
        checkHoliday(input);
        Object.assign(holiday, { day: input.day, name: input.name.trim(), entityId: input.entityId ?? null });
        return holiday;
      }),
    deleteHoliday: (id) =>
      mockWrite(() => {
        requireLevel("superadmin", ONLY);
        const s = state();
        if (!s.holidays.some((h) => h.id === id)) notFound("That holiday");
        s.holidays = s.holidays.filter((h) => h.id !== id);
      }),
    person: (userId, year = thisYear()) =>
      mockRead(() => {
        requireLevel("superadmin", ONLY);
        activePerson(userId);
        return settingsOf(userId, year);
      }),
    adjust: (input) =>
      mockWrite(() => {
        requireLevel("superadmin", ONLY);
        activePerson(input.userId);
        const type = typeOf(input.typeId) ?? invalid("Pick a leave type from the list.", { typeId: "not_found" });
        if (!Number.isInteger(input.halfDays) || input.halfDays === 0 || Math.abs(input.halfDays) > 730) invalid("Enter a whole number of half days other than zero.", { halfDays: "invalid" });
        const note = input.note?.trim() ?? "";
        if (note.length < 3) invalid("Say why in at least 3 characters.", { note: "min" });
        if (note.length > 300) invalid("Keep the note under 300 characters.", { note: "max" });
        state().adjustments.push({ id: newId("lva"), userId: input.userId, type: { id: type.id, name: type.name, code: type.code }, year: input.year, halfDays: input.halfDays, note, by: personRef(viewer().id), at: nowIso() });
        return settingsOf(input.userId, input.year);
      }),
    setEligibility: (input) =>
      mockWrite(() => {
        requireLevel("superadmin", ONLY);
        activePerson(input.userId);
        const type = typeOf(input.typeId) ?? invalid("Pick a leave type from the list.", { typeId: "not_found" });
        if (!type.needsEligibility) invalid(`${type.name} leave is open to everyone, so there is nothing to turn on.`, { typeId: "not_gated" });
        const key = `${input.userId}:${type.id}`;
        if (input.eligible) state().eligibility.add(key);
        else state().eligibility.delete(key);
        return settingsOf(input.userId, thisYear());
      }),
  };
}
