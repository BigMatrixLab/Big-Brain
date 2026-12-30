import { schema } from "@big-brain/db";
import { people, projectSeeds } from "@big-brain/api-client/mock/fixtures";
import { PROJECT_EXTRAS } from "@big-brain/api-client/modules/projects-seed";
import { POSITION_STEP, dateWords } from "../../modules/projects/util";
import { seedRows, type ModuleSeed, type SeedContext } from "../types";
import { clock } from "./clock";

type Row<T extends { $inferInsert: unknown }> = T["$inferInsert"];

/** [author id, hours ago, text] */
type Comment = [string, number, string];

interface CardSpec {
  project: (typeof projectSeeds)[number]["id"];
  title: string;
  /** Index into the project's lanes (Scriptor, Ledger and Bangla NLP: 0 Backlog .. 4 Done; Monsoon: 0 Backlog .. 3 Done). */
  lane: number;
  who: string[];
  /** Due date in days from today (negative = overdue). */
  due: number;
  labels?: string[];
  desc?: string;
  check?: [text: string, done: boolean][];
  comments?: Comment[];
  /** Hours ago the card was made. */
  created?: number;
  by?: string;
}

/**
 * Cards for the active projects, due around today: some overdue, some due this week, some later,
 * a few in Review and Done. Several are assigned to Tanvir, so Home's "My cards" and the dashboards fill up.
 */
const CARDS: CardSpec[] = [
  // Scriptor
  { project: "prj_scriptor", title: "Review the pricing page copy", lane: 1, who: ["usr_tanvir"], due: 2, labels: ["docs"], desc: "Final read of the pricing page text before it goes live.\nCheck Bangla and English versions match.", check: [["Read the English copy", true], ["Read the Bangla copy", false], ["Confirm the plan names", false]], created: 24 * 4, by: "usr_farhan" },
  { project: "prj_scriptor", title: "Approve release notes for v0.9", lane: 3, who: ["usr_tanvir", "usr_farhan"], due: 1, labels: ["docs"], desc: "Release notes for the editor toolbar and PDF fixes.", comments: [["usr_farhan", 20, "Draft is ready for your read. Two lines about PDF tables still to confirm."], ["usr_misbah", 6, "Table page breaks are fixed in v0.9, so that line can stay."]], created: 24 * 3, by: "usr_farhan" },
  { project: "prj_scriptor", title: "Fix toolbar overflow on tablets", lane: 2, who: ["usr_misbah"], due: -2, labels: ["bug", "editor"], desc: "The toolbar wraps onto two lines under 900px and hides the export button.", created: 24 * 9 },
  { project: "prj_scriptor", title: "Redirect loop after sign-in on Safari", lane: 3, who: ["usr_imran"], due: -5, labels: ["bug", "accounts"], comments: [["usr_imran", 30, "Reproduced on Safari 19. The cookie is set after the redirect."]], created: 24 * 12 },
  { project: "prj_scriptor", title: "Table of contents block: nested headings", lane: 2, who: ["usr_farhan", "usr_karim"], due: 4, labels: ["editor"], check: [["Level 2 headings", true], ["Level 3 headings", false]], created: 24 * 6 },
  { project: "prj_scriptor", title: "Dark mode contrast pass", lane: 1, who: ["usr_karim"], due: 6, labels: ["design"], created: 24 * 5 },
  { project: "prj_scriptor", title: "Editor toolbar shipped", lane: 4, who: ["usr_misbah"], due: -3, labels: ["editor"], created: 24 * 16 },
  // Ledger Mobile
  { project: "prj_ledger", title: "Sign off the budget screen", lane: 3, who: ["usr_tanvir", "usr_rafi"], due: 3, labels: ["design"], desc: "The budget screen with the new over-budget state.", comments: [["usr_karim", 12, "Final screens are attached to the Figma page. Over-budget state is in red with a word, not colour alone."]], created: 24 * 8, by: "usr_rafi" },
  { project: "prj_ledger", title: "Over-budget state on the budget screen", lane: 2, who: ["usr_misbah"], due: -1, labels: ["android", "design"], created: 24 * 7 },
  { project: "prj_ledger", title: "Crash when rotating the transaction list", lane: 2, who: ["usr_misbah", "usr_karim"], due: -4, labels: ["android", "bug"], desc: "Rotating the phone with a filter open crashes the list.", created: 24 * 11 },
  { project: "prj_ledger", title: "Sync conflict dialog", lane: 1, who: ["usr_rafi"], due: 5, labels: ["sync"], created: 24 * 4 },
  { project: "prj_ledger", title: "Biometric unlock on iOS", lane: 0, who: [], due: 18, labels: ["ios"], created: 24 * 2 },
  // Monsoon Sensors (lanes: Backlog, To do, In progress, Done)
  { project: "prj_monsoon", title: "Approve the station 4 battery order", lane: 1, who: ["usr_tanvir"], due: 1, labels: ["hardware"], desc: "Two larger battery packs for station 4. Quote attached.", comments: [["usr_tahmina", 9, "Quote is ৳38,500 for two packs, delivery in 5 days."]], created: 24 * 3, by: "usr_ayesha" },
  { project: "prj_monsoon", title: "Book transport for the second field test", lane: 1, who: ["usr_rafi"], due: 7, labels: ["field"], created: 24 * 6 },
  { project: "prj_monsoon", title: "Clean the rain gauge data, 1 to 14 Nov", lane: 2, who: ["usr_nadia"], due: -3, labels: ["data"], created: 24 * 14 },
  { project: "prj_monsoon", title: "Calibrate humidity probe 7", lane: 2, who: ["usr_tahmina"], due: 2, labels: ["hardware"], check: [["Compare to the reference unit", true], ["Record the offset", false]], created: 24 * 5 },
  { project: "prj_monsoon", title: "Replace the battery pack at station 4", lane: 3, who: ["usr_tahmina"], due: -6, labels: ["hardware", "field"], created: 24 * 20 },
  // Bangla NLP Corpus
  { project: "prj_bangla_nlp", title: "Review annotation guidelines v2", lane: 3, who: ["usr_tanvir"], due: 4, labels: ["annotation"], desc: "Second version of the code-mixed tagging guidelines.", comments: [["usr_tahmina", 26, "v2 adds 14 examples for code-mixed sentences. Please read section 3 first."]], created: 24 * 5, by: "usr_tahmina" },
  { project: "prj_bangla_nlp", title: "Annotate batch 09 (1,200 sentences)", lane: 2, who: ["usr_nadia"], due: -2, labels: ["annotation", "data"], created: 24 * 10 },
  { project: "prj_bangla_nlp", title: "Inter-annotator agreement report", lane: 3, who: ["usr_tahmina", "usr_ayesha"], due: 3, labels: ["model", "paper"], created: 24 * 8 },
  { project: "prj_bangla_nlp", title: "Add a news source to the corpus", lane: 1, who: ["usr_ayesha"], due: 8, labels: ["data"], created: 24 * 3 },
];

/** A live card with its id and reference, for other seeds (notifications) to link to. */
export interface LiveCard extends CardSpec {
  id: string;
  ref: string;
  number: number;
}

const nameOf = (id: string): string => people.find((p) => p.id === id)?.name ?? id;

/** The cards with their numbers: each project continues after its highest demo number. */
export function liveCards(): LiveCard[] {
  const next = new Map<string, number>();
  return CARDS.map((spec) => {
    const extra = PROJECT_EXTRAS[spec.project]!;
    const number = next.get(spec.project) ?? Math.max(...extra.cards.map((c) => c.n)) + 1;
    next.set(spec.project, number + 1);
    return { ...spec, number, ref: `${extra.key}-${number}`, id: `crd_${extra.key.toLowerCase()}${number}` };
  });
}

export const projects: ModuleSeed = async (ctx: SeedContext) => {
  const { dayKey, ago } = clock(ctx);
  const cards: Row<typeof schema.cards>[] = [];
  const assignees: Row<typeof schema.cardAssignees>[] = [];
  const cardLabels: Row<typeof schema.cardLabels>[] = [];
  const checklist: Row<typeof schema.checklistItems>[] = [];
  const comments: Row<typeof schema.cardComments>[] = [];
  const history: Row<typeof schema.cardHistory>[] = [];
  const members: Row<typeof schema.projectMembers>[] = [];
  const perLane = new Map<string, number>();

  // Tanvir is on the boards he reviews.
  for (const base of projectSeeds) {
    const extra = PROJECT_EXTRAS[base.id];
    if (!extra || ("archived" in base && base.archived === true)) continue;
    const already = [...base.memberIds, ...(extra.extraMemberIds ?? [])] as string[];
    if (already.includes("usr_tanvir") || extra.overseerId === "usr_tanvir") continue;
    members.push({ projectId: base.id, userId: "usr_tanvir", projectRole: "member", addedBy: base.leadId, addedAt: ago(24 * 30) });
  }

  for (const card of liveCards()) {
    const extra = PROJECT_EXTRAS[card.project]!;
    const slug = card.project.slice(4);
    const lane = extra.lanes[card.lane]!;
    const laneId = `lane_${slug}_${card.lane}`;
    const created = ago(card.created ?? 24 * 5);
    const by = card.by ?? projectSeeds.find((p) => p.id === card.project)!.leadId;
    const dueOn = dayKey(card.due);
    const index = (perLane.get(laneId) ?? 0) + 1;
    perLane.set(laneId, index);
    const doneAt = lane.done ? ago(24 * 2) : null;
    const event = (kind: string, actorId: string, summary: string, at: number) =>
      history.push({ id: `evt_live_${card.id}_${history.length}`, projectId: card.project, cardId: card.id, actorId, kind, summary, at });

    event("card_created", by, `added this card to ${extra.lanes[0]!.name}`, created);
    if (card.who.length > 0) event("card_assigned", by, `assigned ${card.who.map(nameOf).join(" and ")}`, created + 0.1 * 3_600_000);
    event("card_dates", by, `set the due date to ${dateWords(dueOn)}`, created + 0.2 * 3_600_000);
    if (card.lane > 0) event("card_moved", card.who[0] ?? by, `moved this card from ${extra.lanes[0]!.name} to ${lane.name}`, doneAt ?? created + 12 * 3_600_000);

    cards.push({
      id: card.id,
      projectId: card.project,
      boardId: `brd_${slug}`,
      listId: laneId,
      reference: card.ref,
      number: card.number,
      title: card.title,
      description: card.desc ?? "",
      // After the demo cards already in the lane.
      position: 1_000_000 + index * POSITION_STEP,
      startOn: null,
      dueOn,
      completedAt: doneAt,
      completedBy: doneAt === null ? null : (card.who[0] ?? by),
      createdBy: by,
      createdAt: created,
      updatedAt: doneAt ?? created,
      archivedAt: null,
      archivedBy: null,
    });
    for (const userId of card.who) assignees.push({ cardId: card.id, userId, assignedBy: by });
    for (const key of card.labels ?? []) cardLabels.push({ cardId: card.id, labelId: `lbl_${slug}_${key}` });
    (card.check ?? []).forEach(([text, done], i) =>
      checklist.push({
        id: `chk_live_${card.id}_${i}`,
        cardId: card.id,
        text,
        doneAt: done ? ago(6) : null,
        doneBy: done ? (card.who[0] ?? by) : null,
        position: (i + 1) * POSITION_STEP,
        createdAt: created,
      }),
    );
    (card.comments ?? []).forEach(([authorId, hours, body], i) => {
      comments.push({ id: `cmt_live_${card.id}_${i}`, cardId: card.id, authorId, body, createdAt: ago(hours) });
      event("comment_added", authorId, "commented on this card", ago(hours));
    });
  }

  return [
    seedRows(schema.projectMembers, members),
    seedRows(schema.cards, cards),
    seedRows(schema.cardAssignees, assignees),
    seedRows(schema.cardLabels, cardLabels),
    seedRows(schema.checklistItems, checklist),
    seedRows(schema.cardComments, comments),
    seedRows(schema.cardHistory, history),
  ];
};
