import { schema } from "@big-brain/db";
import { createOpportunities } from "@big-brain/api-client/modules/fund-tracker";
import { seedRows, type ModuleSeed } from "../../seed/types";

/** Demo funding calls, the same as the api-client mock's (createOpportunities). */
export const seed: ModuleSeed = async () => {
  const at = Date.parse("2026-09-01T04:00:00Z");
  return [
    seedRows(
      schema.fundOpportunities,
      createOpportunities().map((o) => ({
        id: o.id,
        title: o.title,
        funder: o.funder,
        type: o.type,
        entityScope: o.entityId,
        amountPoisha: o.amountPoisha,
        currency: o.currency,
        closesOn: o.closesOn,
        link: o.link,
        ownerId: o.owner?.id ?? null,
        assigneeIds: o.assignees.map((p) => p.id),
        projectId: o.project?.id ?? null,
        notes: o.notes,
        stage: o.stage,
        position: o.position,
        appliedOn: o.appliedOn,
        decidedAt: o.decidedAt ? Date.parse(o.decidedAt) : null,
        rejectionReason: o.rejectionReason,
        fundId: o.fund?.id ?? null,
        createdAt: at,
        updatedAt: at,
        createdBy: "usr_tanvir",
      })),
    ),
  ];
};
