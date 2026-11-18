# Stepper

Progress through a multi-step flow such as an expense request or 2FA setup.

## Look

Circles: done in green with a check, current filled amber, upcoming outlined grey. Each step has a label and an optional short status line.

## UX rules

- Three to six steps. Labels are short nouns or past-tense states (Submitted, Approved, Paid).
- Show who acted and when under finished steps.
- Let people go back to finished steps when that is safe.

## Accessibility

- An ordered list; the current step has `aria-current="step"`.

Shared with the FUI theme: same `bb-` classes and token names. Icons come from Lucide (see **Icons**).
