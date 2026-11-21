"use client";

import { Fragment, type ReactNode } from "react";
import { Check } from "lucide-react";
import { cx } from "../lib/cx";

export interface Step {
  id: string;
  /** Short noun or past-tense state: Submitted, Approved, Paid. */
  label: string;
  /** Short line under the label: who acted and when ("Nadia · 12 Nov"), or what is pending. */
  detail?: ReactNode;
}

export type StepState = "done" | "current" | "upcoming";

export interface StepperProps {
  /** Three to six steps. */
  steps: Step[];
  /** Index of the current step. Steps before it are done; a value past the end marks all done. */
  current: number;
  /** Lets people go back to a finished step. Only pass it when going back is safe. */
  onStepSelect?: (index: number) => void;
  /** Accessible name, such as "Expense request progress". */
  label?: string;
  className?: string;
}

const STATE_WORD: Record<StepState, string> = { done: "done", current: "current step", upcoming: "not started" };

export function stepState(index: number, current: number): StepState {
  if (index < current) return "done";
  return index === current ? "current" : "upcoming";
}

/** Progress through a multi-step flow. Spec: design/components/standard/Stepper. */
export function Stepper({ steps, current, onStepSelect, label, className }: StepperProps) {
  return (
    // bb-steps--track: Standard's capsule track (v4/forms.css) for this component only, not other
    // step lists such as the expense request's. FUI has no rule for it.
    <ol aria-label={label} className={cx("bb-steps bb-steps--track flex-wrap gap-y-3", className)}>
      {steps.map((step, i) => {
        const state = stepState(i, current);
        const content = (
          <>
            <span className="bb-step__num">
              <span>{state === "done" ? <Check className="bb-ico" aria-hidden /> : i + 1}</span>
            </span>
            <span className="bb-step__label flex flex-col">
              {step.label}
              <span className="bb-sr">, {STATE_WORD[state]}</span>
              {step.detail ? <small>{step.detail}</small> : null}
            </span>
          </>
        );
        return (
          <Fragment key={step.id}>
            <li
              className={cx("bb-step", state === "done" && "is-done", state === "current" && "is-current")}
              aria-current={state === "current" ? "step" : undefined}
            >
              {state === "done" && onStepSelect ? (
                <button
                  type="button"
                  className="flex cursor-pointer items-center gap-2 rounded-control text-left"
                  onClick={() => onStepSelect(i)}
                >
                  {content}
                </button>
              ) : (
                content
              )}
            </li>
            {i < steps.length - 1 ? <li className="bb-step__line" aria-hidden /> : null}
          </Fragment>
        );
      })}
    </ol>
  );
}
