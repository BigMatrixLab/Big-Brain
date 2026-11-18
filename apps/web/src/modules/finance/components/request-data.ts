import type { ExpenseRequest, PersonRef } from "@big-brain/types";
import type { ExpensePerson, ExpenseRequestData } from "@big-brain/ui";

function person(ref: PersonRef): ExpensePerson {
  return { id: ref.id, name: ref.name, role: { name: ref.role.name, color: ref.role.color } };
}

/** The API's request in the shape the ExpenseRequest component takes. */
export function toRequestData(r: ExpenseRequest): ExpenseRequestData {
  const budgetHead = r.paidFrom ? `${r.paidFrom.budgetHeadName} (${r.paidFrom.fundName})` : r.suggestedHead ? `${r.suggestedHead} (suggested)` : undefined;
  return {
    id: r.id,
    reference: r.reference,
    purpose: r.purpose,
    amountPoisha: r.amountPoisha,
    requester: person(r.requester),
    expenseDate: `${r.expenseDate}T12:00:00+06:00`,
    submittedAt: r.submittedAt,
    project: r.project ?? undefined,
    budgetHead,
    receipt: { name: r.receipt.name, sizeBytes: r.receipt.sizeBytes, contentType: r.receipt.contentType },
    status: r.status,
    decidedBy: r.decidedBy ? person(r.decidedBy) : undefined,
    decidedAt: r.decidedAt ?? undefined,
    rejectionReason: r.rejectionReason ?? undefined,
    paidAt: r.paidAt ?? undefined,
    approverLabel: "Superadmin",
  };
}
