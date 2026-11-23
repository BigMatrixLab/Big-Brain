import { index, integer, real, sqliteTable, text } from "drizzle-orm/sqlite-core";
import { id, softDelete, stamps } from "./columns";

// Tables for the Fund tracker (docs/08-database/README.md). Owned by apps/api/src/modules/fund-tracker.
// A card is a funding call; approving it opens a fund in Finance (funds.id kept in fund_id).

export const fundOpportunities = sqliteTable(
  "fund_opportunities",
  {
    id: id(),
    title: text("title").notNull(),
    funder: text("funder").notNull(),
    type: text("type", { enum: ["grant", "fellowship", "award", "investment", "contract", "other"] }).notNull(),
    /** "solutions" or "lab". */
    entityScope: text("entity_scope").notNull(),
    /** Expected amount. */
    amountPoisha: integer("amount_poisha").notNull(),
    closesOn: text("closes_on"),
    link: text("link"),
    ownerId: text("owner_id"),
    /** People working on the call besides the owner, as a JSON array of user ids. Null on older rows means none. */
    assigneeIds: text("assignee_ids", { mode: "json" }).$type<string[]>(),
    projectId: text("project_id"),
    notes: text("notes"),
    stage: text("stage", { enum: ["found", "applying", "applied", "approved", "rejected"] }).notNull(),
    /** Order inside the lane, lower first. A move between two cards takes the midpoint. */
    position: real("position").notNull(),
    appliedOn: text("applied_on"),
    decidedAt: integer("decided_at"),
    rejectionReason: text("rejection_reason"),
    /** The fund opened on approval. */
    fundId: text("fund_id"),
    ...stamps,
    ...softDelete,
  },
  (t) => [index("fund_opportunities_stage_idx").on(t.stage, t.position)],
);

export const fundOpportunityHistory = sqliteTable(
  "fund_opportunity_history",
  {
    id: id(),
    opportunityId: text("opportunity_id").notNull(),
    action: text("action", { enum: ["created", "edited", "moved", "approved", "archived", "restored"] }).notNull(),
    oldValue: text("old_value", { mode: "json" }),
    newValue: text("new_value", { mode: "json" }),
    changedBy: text("changed_by").notNull(),
    changedAt: integer("changed_at").notNull(),
  },
  (t) => [index("fund_opportunity_history_idx").on(t.opportunityId)],
);
