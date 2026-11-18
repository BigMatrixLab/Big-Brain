import { schema } from "@big-brain/db";
import { entries } from "@big-brain/api-client/modules/logbook";
import { isLate, parseLogWeekId } from "@big-brain/shared";
import { seedRows, type ModuleSeed } from "../../seed/types";

// Demo data for the logbook module: the api-client mock's entries (same ids, lines, late and
// missing weeks, edit histories), generated relative to the fixtures' "now" (Wed 18 Nov 2026).
export const seed: ModuleSeed = async () => {
  const stored = [...entries().values()];
  const entryRows = stored.map((e) => {
    const week = parseLogWeekId(e.weekId);
    const submittedAt = e.submittedAt ? Date.parse(e.submittedAt) : null;
    const savedAt = e.savedAt ? Date.parse(e.savedAt) : Date.parse(e.weekId);
    return {
      id: e.id,
      userId: e.personId,
      weekStartOn: e.weekId,
      bullets: e.lines.map((l) => ({ id: l.id, text: l.text, ...(l.day ? { day: l.day } : {}) })),
      status: submittedAt === null ? ("draft" as const) : ("submitted" as const),
      submittedAt,
      editCount: Math.max(0, e.versions.length - 1),
      isLate: submittedAt !== null && week !== null && isLate(week, submittedAt),
      savedAt,
      createdAt: savedAt,
      updatedAt: savedAt,
    };
  });
  const historyRows = stored.flatMap((e) =>
    e.versions.map((v) => ({ id: v.id, entryId: e.id, kind: v.kind, bullets: v.lines, editedBy: v.byId, editedAt: Date.parse(v.at) })),
  );
  return [seedRows(schema.logbookEntries, entryRows), seedRows(schema.logbookEntryHistory, historyRows)];
};
