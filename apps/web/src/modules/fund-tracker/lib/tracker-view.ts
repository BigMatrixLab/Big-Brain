import type { DayKey, FundOpportunity, FundOpportunityInput, FundOpportunityStage, FundOpportunityType } from "@big-brain/types";
import { DEFAULT_CURRENCY, formatMoneyTotals, FUND_STAGES, sumByCurrency } from "@big-brain/shared";

/*
 * Pure helpers for the Fund tracker board: lanes, the summary strip and the card form.
 * Money stays integer poisha; display goes through the shared formatters.
 */

export type Lanes = Record<FundOpportunityStage, FundOpportunity[]>;

/** Cards grouped by lane, each lane in position order. */
export function byLane(cards: readonly FundOpportunity[]): Lanes {
  const lanes = Object.fromEntries(FUND_STAGES.map((s) => [s, [] as FundOpportunity[]])) as Lanes;
  for (const c of [...cards].sort((a, b) => a.position - b.position)) lanes[c.stage].push(c);
  return lanes;
}

/** "৳41.8 lakh" for a lane's expected total, "" for an empty lane. */
export function laneTotal(cards: readonly FundOpportunity[]): string {
  return cards.length ? formatMoneyTotals(sumByCurrency(cards, (c) => c.amountPoisha, (c) => c.currency)) : "";
}

export interface TrackerSummary {
  /** Open calls added up per currency: amounts in different currencies are never mixed or converted. */
  pipelineTotals: [currency: string, poisha: number][];
  pipelineCount: number;
  /** Approved in the calendar year of `today`, per currency. */
  approvedTotals: [currency: string, poisha: number][];
  approvedCount: number;
  /** Approved out of decided (approved plus rejected), as a whole percent; null when nothing is decided. */
  successPct: number | null;
  decided: number;
  /** The earliest deadline from today on among cards still open (Found, Applying). */
  next: { title: string; closesOn: DayKey } | null;
}

export function summarize(cards: readonly FundOpportunity[], today: DayKey): TrackerSummary {
  const open = cards.filter((c) => c.stage === "found" || c.stage === "applying" || c.stage === "applied");
  const year = today.slice(0, 4);
  const approved = cards.filter((c) => c.stage === "approved");
  const approvedThisYear = approved.filter((c) => (c.decidedAt ?? "").startsWith(year));
  const decided = approved.length + cards.filter((c) => c.stage === "rejected").length;
  const upcoming = cards
    .filter((c) => (c.stage === "found" || c.stage === "applying") && c.closesOn && c.closesOn >= today)
    .sort((a, b) => (a.closesOn ?? "").localeCompare(b.closesOn ?? ""))[0];
  return {
    pipelineTotals: sumByCurrency(open, (c) => c.amountPoisha, (c) => c.currency),
    pipelineCount: open.length,
    approvedTotals: sumByCurrency(approvedThisYear, (c) => c.amountPoisha, (c) => c.currency),
    approvedCount: approvedThisYear.length,
    successPct: decided ? Math.round((approved.length * 100) / decided) : null,
    decided,
    next: upcoming?.closesOn ? { title: upcoming.title, closesOn: upcoming.closesOn } : null,
  };
}

// ---------- Card form ----------

export interface OpportunityDraft {
  title: string;
  funder: string;
  type: FundOpportunityType;
  entityId: "solutions" | "lab";
  amountPoisha: number | null;
  currency: string;
  closesOn: string;
  link: string;
  ownerId: string;
  assigneeIds: string[];
  projectId: string;
  notes: string;
}

export type OpportunityErrors = Partial<Record<"title" | "funder" | "amountPoisha" | "link", string>>;

export function opportunityDraft(card: FundOpportunity | null, viewerId: string): OpportunityDraft {
  return {
    title: card?.title ?? "",
    funder: card?.funder ?? "",
    type: card?.type ?? "grant",
    entityId: card?.entityId ?? "lab",
    amountPoisha: card ? card.amountPoisha : null,
    currency: card?.currency ?? DEFAULT_CURRENCY,
    closesOn: card?.closesOn ?? "",
    link: card?.link ?? "",
    ownerId: card ? (card.owner?.id ?? "") : viewerId,
    assigneeIds: card ? card.assignees.map((p) => p.id) : [],
    projectId: card?.project?.id ?? "",
    notes: card?.notes ?? "",
  };
}

export function validateOpportunity(d: OpportunityDraft): OpportunityErrors {
  const errors: OpportunityErrors = {};
  if (d.title.trim().length < 2) errors.title = "Enter the call or programme name.";
  if (!d.funder.trim()) errors.funder = "Enter who gives the money, like \"ICT Division\".";
  if (d.amountPoisha === null || d.amountPoisha < 0) errors.amountPoisha = "Enter the expected amount, like 12,00,000.";
  if (d.link.trim() && !/^https?:\/\/\S+$/i.test(d.link.trim())) errors.link = "Enter a web address starting with https://.";
  return errors;
}

export function opportunityInput(d: OpportunityDraft): FundOpportunityInput {
  return {
    title: d.title.trim(),
    funder: d.funder.trim(),
    type: d.type,
    entityId: d.entityId,
    amountPoisha: d.amountPoisha ?? 0,
    currency: d.currency,
    closesOn: d.closesOn || null,
    link: d.link.trim() || null,
    ownerId: d.ownerId || null,
    // The owner is listed apart, so never also as an assignee.
    assigneeIds: d.assigneeIds.filter((id) => id !== d.ownerId),
    projectId: d.projectId || null,
    notes: d.notes.trim() || null,
  };
}

/** A one-year project from today, as the approve form's starting dates. */
export function defaultDates(today: DayKey): { startsOn: DayKey; endsOn: DayKey } {
  const end = new Date(`${today}T00:00:00Z`);
  end.setUTCFullYear(end.getUTCFullYear() + 1);
  end.setUTCDate(end.getUTCDate() - 1);
  return { startsOn: today, endsOn: end.toISOString().slice(0, 10) };
}
