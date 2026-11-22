/**
 * Fund tracker rules shared by the API, the mock and the web app: lane names, card types,
 * the order of cards in a lane, and deadline states. Days are Dhaka "YYYY-MM-DD".
 */

export const FUND_STAGES = ["found", "applying", "applied", "approved", "rejected"] as const;
export type FundStageKey = (typeof FUND_STAGES)[number];

export const FUND_STAGE_LABEL: Record<FundStageKey, string> = {
  found: "Found",
  applying: "Applying",
  applied: "Applied",
  approved: "Approved",
  rejected: "Rejected",
};

export const FUND_STAGE_HINT: Record<FundStageKey, string> = {
  found: "Calls worth applying for.",
  applying: "Writing the application.",
  applied: "Sent, waiting for the funder.",
  approved: "Each opens as a fund in Finance.",
  rejected: "Move a card back to Found to try again.",
};

export const FUND_OPPORTUNITY_TYPES = ["grant", "fellowship", "award", "investment", "contract", "other"] as const;
export type FundOpportunityTypeKey = (typeof FUND_OPPORTUNITY_TYPES)[number];

export const FUND_OPPORTUNITY_TYPE_LABEL: Record<FundOpportunityTypeKey, string> = {
  grant: "Grant",
  fellowship: "Fellowship",
  award: "Award or prize",
  investment: "Investment",
  contract: "Contract or tender",
  other: "Other",
};

/** The fund type a call opens as: grants and fellowships are grants, investments investments, the rest client money. */
export function fundTypeOfOpportunity(type: FundOpportunityTypeKey): "grant" | "investment" | "client" {
  if (type === "investment") return "investment";
  if (type === "contract" || type === "award") return "client";
  return "grant";
}

/**
 * The position for a card placed at `index` in a lane whose other cards have `positions`
 * (sorted, lowest first): the midpoint between its new neighbours, so no other card moves.
 */
export function positionAt(positions: readonly number[], index: number): number {
  const sorted = [...positions].sort((a, b) => a - b);
  const i = Math.max(0, Math.min(index, sorted.length));
  const before = sorted[i - 1];
  const after = sorted[i];
  if (before === undefined && after === undefined) return 1000;
  if (before === undefined) return (after as number) - 1000;
  if (after === undefined) return before + 1000;
  return (before + after) / 2;
}

export type DeadlineState = "none" | "upcoming" | "soon" | "today" | "overdue";

/** Deadline of a call compared with today: "soon" within 7 days, "overdue" once it has passed. */
export function deadlineState(closesOn: string | null | undefined, today: string): DeadlineState {
  if (!closesOn) return "none";
  if (closesOn < today) return "overdue";
  if (closesOn === today) return "today";
  const days = Math.round((Date.parse(`${closesOn}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86_400_000);
  return days <= 7 ? "soon" : "upcoming";
}

/** "AQS" from "Air quality sensing pilot": first letters, up to four, for a suggested fund code. */
export function suggestFundCode(title: string): string {
  return title
    .split(/[^A-Za-z0-9]+/)
    .filter(Boolean)
    .map((w) => w[0]?.toUpperCase() ?? "")
    .join("")
    .slice(0, 4);
}
