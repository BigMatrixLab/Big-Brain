import { Check, X } from "lucide-react";
import { formatShortDate } from "@big-brain/shared";
import { cx } from "../../lib/cx";
import type { ExpenseRequestData } from "./expense-request";

// The progress steps of an expense request (Submitted, Approval, Paid). Used by ExpenseRequest.

export function firstName(name: string): string {
  return name.replace(/^(Dr|Md|Mr|Mrs|Ms|Prof)\.?\s+/i, "").split(" ")[0] ?? name;
}

export interface Step {
  key: string;
  label: string;
  note?: string;
  state: "done" | "current" | "upcoming" | "rejected";
}

export function stepsFor(r: ExpenseRequestData): Step[] {
  const submitted: Step = {
    key: "submitted",
    label: "Submitted",
    note: formatShortDate(r.submittedAt).replace(/^\w+ /, ""),
    state: "done",
  };
  const decidedNote = [r.decidedAt !== undefined ? formatShortDate(r.decidedAt).replace(/^\w+ /, "") : undefined, r.decidedBy && firstName(r.decidedBy.name)]
    .filter(Boolean)
    .join(" · ");
  if (r.status === "pending") {
    return [
      submitted,
      { key: "approval", label: "Approval", note: r.approverLabel ?? "Superadmin", state: "current" },
      { key: "paid", label: "Paid", state: "upcoming" },
    ];
  }
  if (r.status === "rejected") {
    return [submitted, { key: "approval", label: "Rejected", note: decidedNote, state: "rejected" }];
  }
  const approved: Step = { key: "approval", label: "Approved", note: decidedNote, state: "done" };
  if (r.status === "approved") {
    return [submitted, approved, { key: "paid", label: "Payment", note: "Finance", state: "current" }];
  }
  return [
    submitted,
    approved,
    {
      key: "paid",
      label: "Paid",
      note: r.paidAt !== undefined ? formatShortDate(r.paidAt).replace(/^\w+ /, "") : undefined,
      state: "done",
    },
  ];
}

export function Steps({ steps }: { steps: Step[] }) {
  return (
    <ol className="bb-steps bb-steps--progress m-0 min-w-0 list-none p-0" aria-label="Request progress">
      {steps.map((step, i) => (
        <StepItem key={step.key} step={step} index={i} last={i === steps.length - 1} />
      ))}
    </ol>
  );
}

function StepItem({ step, index, last }: { step: Step; index: number; last: boolean }) {
  const state = step.state;
  const word = state === "done" ? "done" : state === "current" ? "current step" : state === "rejected" ? "rejected" : "not yet";
  return (
    <>
      <li
        className={cx(
          "bb-step min-w-0",
          // Theme gap: FUI colours the done check with --surface on a soft fill, which hides it.
          state === "done" && "is-done fui:[&>span:first-child]:text-success",
          state === "current" && "is-current",
          // Theme gap: no rejected step style; danger tokens until one exists.
          state === "rejected" &&
            "text-danger [&>span:first-child]:border-danger fui:[&>span:first-child]:bg-danger-soft standard:[&>span:first-child]:bg-danger standard:[&>span:first-child]:text-surface",
        )}
        aria-current={state === "current" ? "step" : undefined}
      >
        <span className="bb-step__num">
          <span>
            {state === "done" ? (
              <Check className="bb-ico" aria-hidden />
            ) : state === "rejected" ? (
              <X className="bb-ico" aria-hidden />
            ) : (
              index + 1
            )}
          </span>
        </span>
        <span className="bb-step__label">
          {step.label}
          <span className="bb-sr">, {word}</span>
          <small>{step.note || " "}</small>
        </span>
      </li>
      {!last && <li className="bb-step__line min-w-2 max-w-10 flex-1" aria-hidden />}
    </>
  );
}
