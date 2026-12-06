import { schema } from "@big-brain/db";
import { isLate, logWeekFor, shiftLogWeek, type LogWeek } from "@big-brain/shared";
import { seedRows, type ModuleSeed, type SeedContext } from "../types";

const DAY = 86_400_000;
const HOUR = 3_600_000;

type How = "on-time" | "late" | "draft";

interface WeekPlan {
  /** Weeks back from the current one: 2 is two weeks ago. */
  back: number;
  how: How;
}

/** Each person's weeks. A week left out is missing. Tanvir has none, so his "weeks not logged" notice stays. */
const PLANS: Record<string, WeekPlan[]> = {
  usr_farhan: [{ back: 2, how: "on-time" }, { back: 1, how: "on-time" }, { back: 0, how: "draft" }],
  usr_rafi: [{ back: 2, how: "on-time" }, { back: 1, how: "on-time" }],
  usr_sadia: [{ back: 2, how: "on-time" }, { back: 1, how: "late" }],
  usr_ayesha: [{ back: 2, how: "on-time" }, { back: 1, how: "on-time" }, { back: 0, how: "draft" }],
  usr_tahmina: [{ back: 2, how: "on-time" }, { back: 1, how: "on-time" }],
  usr_nadia: [{ back: 2, how: "late" }],
  usr_misbah: [{ back: 2, how: "on-time" }, { back: 1, how: "on-time" }],
  usr_imran: [{ back: 2, how: "on-time" }],
  usr_karim: [{ back: 2, how: "on-time" }, { back: 1, how: "late" }],
};

/** Three lines per person and week: two weeks ago, last week, this week. */
const LINES: Record<string, string[][]> = {
  usr_farhan: [
    ["Reviewed the PDF export fix with Misbah.", "Planned the comment threads work for next sprint.", "Interviewed two developers for the January hire."],
    ["Shipped the table of contents block.", "Wrote the release notes for v0.9 and sent them for approval.", "Paired with Imran on the sign-in redirect on Safari."],
    ["Started the nested headings for the table of contents.", "Reviewed three pull requests."],
  ],
  usr_rafi: [
    ["Ran the Ledger Mobile sprint planning.", "Prepared the Monsoon Sensors transport plan.", "Updated the project risks sheet."],
    ["Followed up on the Ledger Mobile crash on rotation.", "Reviewed the sync conflict dialog design.", "Booked the vendor demo for the field data loggers."],
    [],
  ],
  usr_sadia: [
    ["Processed November payslips and the salary sheet.", "Sorted the office supplies order.", "Filed the vendor invoices."],
    ["Closed the October month-end with Tanvir.", "Collected receipts for the Sylhet field test.", "Updated the leave calendar."],
    [],
  ],
  usr_ayesha: [
    ["Calibrated probes 1 to 6 with Nadia.", "Wrote the methods section for the sensor paper.", "Ordered two spare humidity probes."],
    ["Planned the second Sylhet field test.", "Reviewed the station 4 battery quote.", "Read the new rain gauge data."],
    ["Drafted the field test plan."],
  ],
  usr_tahmina: [
    ["Wrote annotation guidelines v2.", "Reviewed 400 sentences from batch 08.", "Met the annotators about code-mixed text."],
    ["Finished guidelines v2 and sent them for review.", "Started the agreement report.", "Replaced the battery pack at station 4."],
    [],
  ],
  usr_nadia: [
    ["Annotated 900 sentences for batch 08.", "Cleaned the rain gauge data up to 7 Nov.", "Ordered two spare probes."],
    [],
    [],
  ],
  usr_misbah: [
    ["Fixed table page breaks in PDF export.", "Reviewed the Ledger Mobile budget screen build.", "Wrote tests for the export module."],
    ["Looked into the toolbar overflow on tablets.", "Reproduced the rotation crash on two Android phones.", "Helped Imran with the Safari cookie bug."],
    [],
  ],
  usr_imran: [
    ["Wrote the release notes for the editor toolbar.", "Reproduced the Safari redirect loop.", "Added tests for sign-in."],
    [],
    [],
  ],
  usr_karim: [
    ["Updated the transaction list to the new spacing.", "Drew the over-budget state.", "Exported icons for the dark mode pass."],
    ["Finished the dark mode contrast review.", "Cleaned up the Figma pages.", "Sent the final budget screens to Rafi."],
    [],
  ],
};

export const logbook: ModuleSeed = async (ctx: SeedContext) => {
  const current = logWeekFor(ctx.now);
  const entries: (typeof schema.logbookEntries.$inferInsert)[] = [];
  const history: (typeof schema.logbookEntryHistory.$inferInsert)[] = [];

  for (const [userId, plan] of Object.entries(PLANS)) {
    for (const { back, how } of plan) {
      const week: LogWeek = shiftLogWeek(current, -back);
      const texts = LINES[userId]?.[2 - back] ?? [];
      if (texts.length === 0) continue;
      const draft = how === "draft";
      // On time: Thursday 4 pm Dhaka. Late: Friday 11 am. Drafts are saved on the week's Tuesday (or today).
      const submittedAt = draft ? null : week.start.getTime() + (how === "late" ? 5 * DAY + 11 * HOUR : 4 * DAY + 16 * HOUR);
      const savedAt = submittedAt ?? Math.min(ctx.now, week.start.getTime() + 2 * DAY + 14 * HOUR);
      const id = `lbe_live_${userId.slice(4)}_${week.id}`;
      entries.push({
        id,
        userId,
        weekStartOn: week.id,
        bullets: texts.map((text, i) => ({ id: `lbl_live_${userId.slice(4)}_${week.id}_${i}`, text, day: new Date(week.start.getTime() + (i % 5) * DAY + 6 * HOUR).toISOString().slice(0, 10) })),
        status: draft ? "draft" : "submitted",
        submittedAt,
        editCount: 0,
        isLate: submittedAt !== null && isLate(week, submittedAt),
        savedAt,
        createdAt: savedAt,
        updatedAt: savedAt,
      });
      if (submittedAt !== null) history.push({ id: `lgh_${id}`, entryId: id, kind: "submitted", bullets: texts, editedBy: userId, editedAt: submittedAt });
    }
  }

  return [seedRows(schema.logbookEntries, entries), seedRows(schema.logbookEntryHistory, history)];
};
