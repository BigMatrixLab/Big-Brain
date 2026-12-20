import type { EntityId, PersonRef } from "./core";
import type { DayKey } from "./finance";

// Types for the Fund tracker (docs/01-product/feature-plan.md, Fund tracker): funding calls
// moved through Found, Applying, Applied, then Approved (opens a fund in Finance) or Rejected.
// Money is integer poisha; days are "YYYY-MM-DD" in Dhaka.

export type FundOpportunityStage = "found" | "applying" | "applied" | "approved" | "rejected";

export type FundOpportunityType = "grant" | "fellowship" | "award" | "investment" | "contract" | "other";

export interface FundOpportunity {
  id: string;
  title: string;
  funder: string;
  type: FundOpportunityType;
  entityId: EntityId;
  /** Expected amount, in hundredths of `currency` (called poisha for taka). */
  amountPoisha: number;
  /** ISO 4217 code of the amount, "BDT" unless the funder pays in another currency. Never converted. */
  currency: string;
  /** Closing deadline of the call, when it has one. */
  closesOn: DayKey | null;
  /** The call's web page. */
  link: string | null;
  /** The one person accountable for the call. */
  owner: PersonRef | null;
  /** Others working on the application, besides the owner. */
  assignees: PersonRef[];
  project: { id: string; name: string } | null;
  notes: string | null;
  stage: FundOpportunityStage;
  /** Order inside its lane; lower comes first. */
  position: number;
  /** Stamped the first time the card reaches Applied. */
  appliedOn: DayKey | null;
  /** When it was approved or rejected. */
  decidedAt: string | null;
  rejectionReason: string | null;
  /** The fund opened when the card was approved. */
  fund: { id: string; name: string; code: string | null } | null;
  createdAt: string;
  /** When it was archived; only set on calls from the archived list. */
  archivedAt?: string | null;
}

export interface FundOpportunityInput {
  title: string;
  funder: string;
  type: FundOpportunityType;
  entityId: EntityId;
  amountPoisha: number;
  /** ISO 4217 code, "BDT" when left out. */
  currency?: string;
  closesOn?: DayKey | null;
  link?: string | null;
  ownerId?: string | null;
  /** People working on it besides the owner (the owner is dropped from the list). Left out on edit: unchanged. */
  assigneeIds?: string[];
  projectId?: string | null;
  notes?: string | null;
  /** New cards only; Found when left out. Never Approved: approving opens a fund. */
  stage?: Exclude<FundOpportunityStage, "approved">;
}

export interface MoveFundOpportunityInput {
  stage: Exclude<FundOpportunityStage, "approved">;
  /** Place in the target lane, from 0. The end when left out. */
  index?: number;
  /** Moving to Rejected: why, shown on the card. */
  reason?: string | null;
}

/** Approving a card opens it as a fund with these details. */
export interface ApproveFundOpportunityInput {
  /** Project title of the fund; the card's title when left out. */
  name?: string;
  totalPoisha: number;
  startsOn: DayKey;
  endsOn: DayKey;
  /** Fund code for expense numbers, "HT". */
  code?: string | null;
}

export interface FundOpportunityQuery {
  entity?: "all" | EntityId;
  /** The archived calls instead of the board's, newest archived first. */
  archived?: boolean;
}

/** What a file on a funding call is. */
export type FundOpportunityFileKind = "call" | "draft" | "submitted" | "other";

/** A file attached to a funding call: the call document, a draft, the submitted application. */
export interface FundOpportunityFile {
  /** The attachment's id (removing it uses this). */
  id: string;
  kind: FundOpportunityFileKind;
  name: string;
  sizeBytes: number;
  contentType: string;
  /** The stored file; ask `files.url` for a short-lived download link. */
  fileId: string;
  addedBy: PersonRef;
  addedAt: string;
}

/** One line of a card's history, newest first. */
export interface FundOpportunityEvent {
  id: string;
  action: "created" | "edited" | "moved" | "approved" | "archived" | "restored" | "file_added" | "file_removed";
  /** In words: "Moved from Found to Applying", "Added Call document: call.pdf". */
  summary: string;
  actor: PersonRef;
  at: string;
}

/** A card with its files and history, for the detail panel. */
export interface FundOpportunityDetail extends FundOpportunity {
  files: FundOpportunityFile[];
  history: FundOpportunityEvent[];
}

export interface AddFundOpportunityFileInput {
  kind: FundOpportunityFileKind;
  /** The uploaded file. `file` (a Blob) is uploaded by the client first and never sent as JSON. */
  file: { name: string; sizeBytes: number; contentType: string; fileId?: string; file?: Blob };
}

/** Who uses the Fund tracker besides Superadmins (GET and PUT /v1/fund-tracker/access, Superadmins only). */
export interface FundTrackerAccess {
  /** People a Superadmin gave the Fund tracker to, by name. */
  people: PersonRef[];
  /** Everyone it can be given to: active Members and Admins, by name. Superadmins always have it. */
  candidates: PersonRef[];
}

export interface FundTrackerAccessInput {
  userIds: string[];
}
